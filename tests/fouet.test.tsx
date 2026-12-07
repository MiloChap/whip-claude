import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const BANDE = {
  plugin: 'fouet',
  component: 'AbovePrompt',
  requestId: 'fouet',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const AU_TRAVAIL = { ...BANDE, props: { ...BANDE.props, isWorking: true } } as const

const LIGNE = {
  plugin: 'fouet',
  component: 'Spinner',
  requestId: 'agent-1',
  props: { word: 'Sauteing', message: null, suffix: '…', mode: 'thinking' },
} as const

const WHIP = {
  command: 'whip',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 80 },
} as const

type Trouve = { text: string; props: Record<string, unknown> } | undefined
type Dessin = {
  find: (q: { type?: 'Svg' | 'Text' | 'Box'; text?: RegExp; key?: string }) => Promise<Trouve>
}
// L'image Svg affichée, pour vérifier qu'elle change au fil du coup.
const source = async (ui: Dessin) => (await ui.find({ type: 'Svg' }))?.props.source
// Le mot de réflexion : le texte qui finit par « … ».
const mot = async (ui: Dessin) => (await ui.find({ type: 'Text', text: /…$/ }))?.text.slice(0, -1)
const etoile = async (ui: Dessin) => (await ui.find({ type: 'Text', text: /^[·✢✳✶✻✽]$/ }))?.text

// Ce que dessinerait Claude Code sans le mod.
const moteur = (on: On) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>moteur</Text>
  })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
}

test('/whip hors tour : Clawd animé avec le bouton, puis la fenêtre disparaît', async ($, on) => {
  const horloge = mock.clock(on)
  on('command.register', () => ({ value: { command: 'whip' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })

  const avant = await $.ui.mount({ ...BANDE, surface: 'vscode' })
  expect(await avant.find({ type: 'Svg' })).toBeUndefined()
  await avant.unmount()

  const r = await $.command.run(WHIP)
  expect(r.text).toBeUndefined() // rien dans la conversation

  const ui = await $.ui.mount({ ...BANDE, surface: 'vscode' })
  expect(await ui.find({ key: 'fouetter' })).toBeDefined()
  const image1 = await source(ui)
  await horloge.advance(120)
  expect(await source(ui)).not.toBe(image1) // le mod change l'image lui-même
  await ui.unmount()

  const terminal = await $.ui.mount({ ...BANDE, surface: 'terminal' })
  expect(await terminal.find({ key: 'fouetter' })).toBeDefined()
  await terminal.unmount()

  await horloge.advance(3000)
  const apres = await $.ui.mount({ ...BANDE, surface: 'vscode' })
  expect(await apres.find({ key: 'fouetter' })).toBeUndefined()
  await apres.unmount()
})

test('pendant un tour dans VS Code : la ligne d’activité est masquée, tout est dans la bande', async ($, on) => {
  mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const ligne = await $.ui.mount({ ...LIGNE, surface: 'vscode' })
  expect(await ligne.find({ type: 'Text' })).toBeUndefined()
  expect(await ligne.find({ type: 'Svg' })).toBeUndefined()
  await ligne.unmount()

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  expect(await etoile(bande)).toBeDefined()
  expect(await mot(bande)).toBeDefined()
  expect(await bande.find({ type: 'Svg' })).toBeDefined()
  expect((await bande.find({ key: 'fouetter' }))?.text.trim()).toBe('Whip it !')
  expect(await bande.find({ type: 'Text', text: /CLAC|n°|coup/ })).toBeUndefined()
  await bande.unmount()

  // Le terminal garde sa ligne d'activité et n'a pas de bande pendant le tour.
  const terminal = await $.ui.mount({ ...AU_TRAVAIL, surface: 'terminal' })
  expect(await terminal.find({ key: 'fouetter' })).toBeUndefined()
  await terminal.unmount()
})

test('le mot est celui de Claude Code et le reste après un coup ; le coup dure moins d’une demi-seconde', async ($, on) => {
  const horloge = mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  // La ligne d'activité (masquée) donne son mot à la bande.
  const ligne = await $.ui.mount({ ...LIGNE, surface: 'vscode' })
  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  const repos = await source(bande)
  const e1 = await etoile(bande)
  await horloge.advance(130)
  expect(await etoile(bande)).not.toBe(e1) // l'étoile tourne
  expect(await mot(bande)).toBe('Sauteing')

  await bande.press({ key: 'fouetter' })
  expect(await mot(bande)).toBe('Sauteing') // un coup ne change pas le mot
  await horloge.advance(120)
  expect(await source(bande)).not.toBe(repos)
  await horloge.advance(330) // 450 ms en tout, hit-stop compris
  expect(await source(bande)).toBe(repos) // Clawd revenu au repos

  // Un second coup rapproché : même mot, mais plus intense (Clawd s'énerve).
  await bande.press({ key: 'fouetter' })
  expect((await bande.find({ type: 'Text', text: /^\S+!$/ }))?.text).toBe('Sauteing!')
  await bande.unmount()
  await ligne.unmount()
})

test('pendant un tour, la sous-ligne donne le temps écoulé, puis la réplique après un coup', async ($, on) => {
  const horloge = mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  expect(await bande.find({ type: 'Text', text: /^0 s$/ })).toBeDefined()
  await horloge.advance(1_100) // relu à chaque battement de l'étoile (120 ms)
  expect(await bande.find({ type: 'Text', text: /^1 s$/ })).toBeDefined()

  await bande.press({ key: 'fouetter' })
  expect(await bande.find({ type: 'Text', text: /^«.*»$/ })).toBeDefined()
  await horloge.advance(3100)
  expect(await bande.find({ type: 'Text', text: /^«.*»$/ })).toBeUndefined()
  await bande.unmount()
})

test('la carte n’impose aucune largeur (une largeur de 100 % + marges débordait)', async ($, on) => {
  mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  const racine = await bande.find({ key: 'carte' })
  expect(racine).toBeDefined()
  expect(racine?.props.width).toBeUndefined()
  expect(racine?.props.justifyContent).toBeUndefined()
  await bande.unmount()
})

test('le temps reste affiché pendant la réplique, qui apparaît à côté du bouton', async ($, on) => {
  mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  expect(await bande.find({ type: 'Text', text: /^«.*»$/ })).toBeUndefined()
  await bande.press({ key: 'fouetter' })
  expect(await bande.find({ type: 'Text', text: /^«.*»$/ })).toBeDefined()
  expect(await bande.find({ type: 'Text', text: /^\d+ s$/ })).toBeDefined()
  await bande.unmount()
})

test('les coups font monter la rage, niveau par niveau, puis Clawd se calme', async ($, on) => {
  const horloge = mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  const calme = await source(bande)
  for (let k = 0; k < 7; k++) {
    await bande.press({ key: 'fouetter' })
    await horloge.advance(100)
  }
  // Rage maximale : le mot passe en majuscules, sans aucun compteur affiché.
  expect(await bande.find({ type: 'Text', text: /^[A-ZÉ]+!!$/ })).toBeDefined()
  expect(await bande.find({ type: 'Text', text: /n°|coup|×\d/ })).toBeUndefined()

  // La jauge redescend après 1,5 s sans coup, d'un cran toutes les 0,6 s.
  await horloge.advance(1500 + 600 * 9 + 200)
  expect(await bande.find({ type: 'Text', text: /^\S+!+$/ })).toBeUndefined() // le mot, pas « Whip it ! »
  expect(await source(bande)).toBe(calme)
  await bande.unmount()
})

test('/whip off range tout (ligne de Claude Code d’origine), /whip on le ressort', async ($, on) => {
  mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const off = await $.command.run({ ...WHIP, args: 'off' })
  expect(off.text).toContain('/whip on')
  const ligne = await $.ui.mount({ ...LIGNE, surface: 'vscode' })
  expect(await ligne.find({ type: 'Text', text: /moteur/ })).toBeDefined()
  await ligne.unmount()
  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  expect(await bande.find({ key: 'fouetter' })).toBeUndefined()
  await bande.unmount()

  await $.command.run({ ...WHIP, args: 'on' })
  const revenue = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  expect(await revenue.find({ key: 'fouetter' })).toBeDefined()
  await revenue.unmount()
})

test('/whip se déclare immédiate (en plein tour) avec /fouet comme alias', async ($, on) => {
  const declarees: unknown[] = []
  on('command.register', (_, e) => {
    declarees.push(e)

    return { value: { command: 'whip' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect(declarees[0]).toMatchObject({ name: 'whip', immediate: true, aliases: ['fouet'] })
})

test('chaque niveau de rage se lit dans le mot et la réplique', async ($, on) => {
  const horloge = mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  const vus: string[] = []
  for (let k = 0; k < 7; k++) {
    await bande.press({ key: 'fouetter' })
    await horloge.advance(400) // un rythme de clic lent reste compté
    vus.push((await bande.find({ type: 'Text', text: /^\S+[…!]$/ }))?.text ?? '') // le mot, pas « Whip it ! »
  }
  expect(vus[0]).toMatch(/[a-z]…$/) // 1 coup : calme
  expect(vus[1]).toMatch(/[a-z]!$/) // 2 : niveau 1
  expect(vus[3]).toMatch(/[a-z]!!$/) // 4 : niveau 2
  expect(vus[6]).toMatch(/^[A-ZÉ]+!!$/) // 7 : niveau 3
  expect(await bande.find({ type: 'Text', text: /FORME FINALE|9000|Omae|ULTRA|KAMEHAME|Super Clawd|BANKAI|GPU|NANI|ACTIVÉ|100 %|aura dorée|WARUDO|tremble|jusqu’à l’os/ })).toBeDefined()
  await bande.unmount()
})

test('une seule ligne, même avec une longue réplique : rien ne passe à la ligne', async ($, on) => {
  const horloge = mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  for (let k = 0; k < 7; k++) {
    await bande.press({ key: 'fouetter' })
    await horloge.advance(100)
  }
  const racine = await bande.find({ key: 'carte' })
  expect(racine?.props.flexWrap).toBe('nowrap')
  // La réplique (longue en rage 3) se coupe au lieu de pousser Clawd et le bouton.
  const replique = await bande.find({ type: 'Text', text: /^«.*»$/ })
  expect(replique?.props.wrap).toBe('truncate-end')
  await bande.unmount()
})

test('les répliques changent d’un coup à l’autre', async ($, on) => {
  const horloge = mock.clock(on)
  moteur(on)
  await $.turn.start({ text: 'go', turnId: 'tour-1' })

  const bande = await $.ui.mount({ ...AU_TRAVAIL, surface: 'vscode' })
  const vues: string[] = []
  for (let k = 0; k < 5; k++) {
    await bande.press({ key: 'fouetter' })
    vues.push((await bande.find({ type: 'Text', text: /^«.*»$/ }))?.text ?? '')
    await horloge.advance(3300) // la réplique s'efface et Clawd redevient calme
  }
  expect(new Set(vues).size).toBe(5)
  await bande.unmount()
})
