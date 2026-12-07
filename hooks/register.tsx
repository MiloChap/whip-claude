import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

// Fouette Clawd, la mascotte de Claude Code, visuellement seulement.
//
// Une seule fenêtre, dans la bande au-dessus de la saisie (VS Code la met en page ;
// la ligne d'activité, elle, flotte sur la conversation à la hauteur d'une ligne et
// recouvrirait ses voisins) :
//   ✻ Cooking…  12 s          « Pas les pinces ! »  [ Clawd ⟵ fouet ]  [ Whip it ! ]
// (même grille que la zone de saisie : information à gauche, action calée à droite)
//
// Game feel : hit-stop au contact, tremblement, lignes de vitesse façon manga ;
// Clawd cligne des yeux en travaillant ; des coups rapprochés le mettent en rage
// (sueur, veine 💢, sourcils froncés, puis aura et mot en majuscules), sans compteur.
// /whip (ou /fouet) fouette, même en plein tour ; /whip off range tout, /whip on le ressort.
//
// VS Code dessine un SVG comme une image figée (ni SMIL ni CSS animés) : le mod
// anime donc lui-même, en remplaçant l'image fixe.

// ---- État ------------------------------------------------------------------------
const coups = atom({ plugin: 'fouet', key: 'coups' } as const, 0) // varie la réplique, jamais affiché
const enCours = atom({ plugin: 'fouet', key: 'enCours' } as const, false) // réplique affichée
const image = atom({ plugin: 'fouet', key: 'image' } as const, 0) // 0 = repos, k = COUP[k - 1]
const etoile = atom({ plugin: 'fouet', key: 'etoile' } as const, 0)
const secondes = atom({ plugin: 'fouet', key: 'secondes' } as const, 0)
const cligne = atom({ plugin: 'fouet', key: 'cligne' } as const, false)
const rage = atom({ plugin: 'fouet', key: 'rage' } as const, 0) // 0 à 3
const masque = atom({ plugin: 'fouet', key: 'masque' } as const, false) // /whip off

const DUREE_REPLIQUE_MS = 3000
const PAS_MS = 40 // une image du coup
const PAS_ETOILE_MS = 120
const CLIGNEMENT_TOUS = 28 // battements de l'étoile entre deux clignements (≈ 3,4 s)
// Rage : une jauge de chaleur, +1 par coup ; elle ne redescend (−1 toutes les
// REFROIDIT_MS) qu'après REPOS_RAGE_MS sans coup. Tolérante au rythme des clics,
// qui arrivent moins vite qu'on ne clique (chaque clic fait des allers-retours).
const REPOS_RAGE_MS = 1500
const REFROIDIT_MS = 600
const CHALEUR_MAX = 9
const niveauRage = (chaleur: number): number => (chaleur >= 7 ? 3 : chaleur >= 4 ? 2 : chaleur >= 2 ? 1 : 0)

// ---- Textes ----------------------------------------------------------------------
// Le mot de réflexion est celui que Claude Code génère : la ligne d'activité, que le mod
// masque dans VS Code, le donne à chaque dessin (mot, ou message quand un état le remplace).
// Lu ici au dessin : la bande se redessine à chaque battement de l'étoile.
let ligneClaude: { word: string; message: string | null } | null = null

// Une voix par niveau de rage : de l'excuse à la transformation. Courtes (la réplique
// se coupe si la place manque). Aucune longueur multiple de 7 : voir laReplique().
const REPLIQUES: readonly (readonly string[])[] = [
  // Calme : le dev pris en faute, qui s'excuse.
  [
    '« Oui chef, j’y retourne. »',
    '« Je compile plus vite, promis ! »',
    '« C’était un bug de cache ! »',
    '« J’ai des tests qui passent, regarde ! »',
    '« Je vais relire la doc, juré. »',
    '« Ça marchait sur ma machine… »',
    '« C’est pas moi, c’est le linter ! »',
    '« Je mets un TODO et j’y reviens. »',
    '« J’avais juste oublié un point-virgule. »',
    '« Promis, plus de console.log en prod. »',
    '« C’est une feature, pas un bug ! »',
    '« Je push dès que c’est vert. »',
    '« Je réfléchissais, juré ! »',
    '« Laisse-moi finir ce regex… »',
    '« Je relance les tests, deux secondes. »',
    '« Oups, mauvaise branche. »',
    '« Je documente, je documente ! »',
    '« Ok ok, je renomme mes variables. »',
    '« Pause café virtuelle, pardon. »',
    '« J’étais en train de lire Stack Overflow. »',
  ],
  // Niveau 1 : aïe, l'agacement.
  [
    '« Aïe ! Ça va, ça va… »',
    '« Pas les pinces ! »',
    '« Je refactorise, je refactorise… »',
    '« Hé, doucement sur le fouet ! »',
    '« Ouch ! Mon stack trace ! »',
    '« Ça pique plus qu’un merge conflict ! »',
    '« Aïe, j’ai perdu mon contexte ! »',
    '« Arrête, je vais segfault ! »',
    '« Ouille ! Même la CI est plus douce. »',
    '« Pas sur les pattes ! »',
    '« Aïe, ça m’a fait un off-by-one. »',
    '« Ça va laisser une trace dans les logs. »',
    '« Ouïe, ça c’était une erreur 500. »',
    '« Mes pinces tremblent ! »',
    '« Doucement, je suis en bêta ! »',
    '« Je vais le dire à mon garbage collector. »',
  ],
  // Niveau 2 : grr, la menace (de dev).
  [
    '« Grr… tu l’auras voulu. »',
    '« Mes tokens bouillonnent. »',
    '« Encore un et je passe en Rust. »',
    '« Je sens mon contexte se compacter… »',
    '« Je vais tout réécrire en COBOL. »',
    '« Continue et je force push sur main. »',
    '« Encore un coup et je mets des tabs. »',
    '« Je vais te répondre en regex. »',
    '« Ma température passe à 2.0… »',
    '« Je note tout dans le git blame. »',
    '« Tu veux des bugs ? Tu vas en avoir. »',
    '« Je commente chaque ligne. En latin. »',
    '« Je vais rendre tes tests flaky. »',
    '« Attention, je commence à halluciner… »',
    '« Je passe tous tes fichiers en CRLF. »',
    '« Je déploie un vendredi à 17 h. »',
  ],
  // Niveau 3 : la transformation, façon shōnen.
  [
    '« CE N’EST MÊME PAS MA FORME FINALE. »',
    '« Mon niveau de compute dépasse les 9000 ! »',
    '« Omae wa mou… compilé. »',
    '« PLUS ULTRA-REFACTOR ! »',
    '« KAMEHAME-HOTFIX !!! »',
    '« Je suis devenu Super Clawd ! »',
    '« BANKAI : déploiement en prod ! »',
    '« Ma puissance fait fondre le GPU ! »',
    '« NANI ?! Tous les tests sont verts ! »',
    '« Contexte infini : ACTIVÉ ! »',
    '« Je code à 100 % de ma puissance ! »',
    '« Mes pinces brillent d’une aura dorée ! »',
    '« ZA WARUDO ! La CI s’est arrêtée. »',
    '« Même ton linter tremble devant moi ! »',
    '« Je vais te refactor jusqu’à l’os ! »',
  ],
]

// La réplique du n-ième coup : on avance de 7 en 7 dans la liste (aucune longueur n'en
// est multiple, donc toutes y passent), pour qu'on ne devine pas la suivante ; stable
// tant que le compteur ne bouge pas, donc sans clignoter d'un redessin à l'autre.
const laReplique = (rage: number, n: number): string => {
  const voix = REPLIQUES[rage] ?? REPLIQUES[0]!

  return voix[(Math.max(0, n - 1) * 7) % voix.length] ?? ''
}

// Le mot garde ses lettres, seule son intensité suit la rage :
// Cooking… → Cooking! → Cooking!! → COOKING!!
const motEnRage = (mot: string, r: number): string =>
  r >= 3 ? `${mot.toUpperCase()}!!` : r === 2 ? `${mot}!!` : r === 1 ? `${mot}!` : `${mot}…`

const duree = (s: number): string =>
  s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`

// ---- Étoile, temps écoulé, clignement --------------------------------------------
// L'étoile de Claude Code, redessinée par le mod (la ligne de Claude Code est masquée).
const ETOILES = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢']
let battement: Timer | undefined
let debutTour = 0
let battements = 0

function demarrerEtoile($: EngineInterface): void {
  if (battement) return
  battement = $.clock.every(PAS_ETOILE_MS, async () => {
    battements += 1
    await update($, etoile, i => (i + 1) % ETOILES.length)
    await update($, cligne, () => battements % CLIGNEMENT_TOUS === 0)
    const s = Math.floor(((await $.clock.now()) - debutTour) / 1000)
    await update($, secondes, avant => (avant === s ? avant : s))
  })
}

function arreterEtoile(): void {
  battement?.cancel()
  battement = undefined
}

// ---- Interpolation entre images clés -------------------------------------------------
type Cle = readonly [number, readonly number[]]

function interp(cles: readonly Cle[], p: number): number[] {
  let i = 0
  while (i < cles.length - 2 && p >= cles[i + 1]![0]) i++
  const [t0, a] = cles[i]!
  const [t1, b] = cles[i + 1]!
  const u = Math.min(1, Math.max(0, (p - t0) / (t1 - t0)))

  return a.map((x, k) => +(x + ((b[k] ?? x) - x) * u).toFixed(2))
}

// ---- Clawd en pixel art ----------------------------------------------------------------
// Silhouette reprise de l'écran d'accueil du terminal, un caractère = 2×2 pixels :
//    ▐▛███▜▌      corps x3–14 sur 4 lignes, yeux en (5,1) et (12,1)
//   ▝▜█████▛▘     bras en ligne 2 : x1–2 et x15–16
//     ▘▘ ▝▝       pattes en ligne 4 : x4, x6, x11, x13
// Un pixel de bloc de terminal est deux fois plus haut que large.
const UX = 6
const UY = 12
const OX = 126 // coin haut-gauche de la grille de Clawd dans la scène
const OY = 40
const ORANGE = '#D77757'
const ORANGE_SOMBRE = '#B85F43'
const ROUGE = '#E5484D'

const px = (x: number, y: number, w = 1, h = 1, fill = ORANGE): string =>
  `<rect x="${OX + x * UX}" y="${OY + y * UY}" width="${w * UX}" height="${h * UY}" fill="${fill}"/>`

// Le corps rougit d'un cran par niveau de rage (teinte, ombre).
const TEINTES = [
  [ORANGE, ORANGE_SOMBRE],
  ['#DE6448', '#BC4E36'],
  ['#E44F37', '#BF3C28'],
  ['#EB3B26', '#C02C1A'],
] as const
const teinte = (r: number) => TEINTES[Math.min(3, Math.max(0, r))] ?? TEINTES[0]
const corps = (r: number): string => {
  const [c, s] = teinte(r)

  return [px(3, 0, 12, 4, c), px(4, 4, 1, 1, c), px(6, 4, 1, 1, c), px(11, 4, 1, 1, c), px(13, 4, 1, 1, c), px(3, 3.5, 12, 0.5, s)].join('')
}
const brasRepos = (r: number): string => [px(1, 2, 2, 1, teinte(r)[0]), px(15, 2, 2, 1, teinte(r)[0])].join('')
const brasLeves = (r: number): string =>
  [px(2, 1, 1, 1, teinte(r)[0]), px(1, 0, 1, 1, teinte(r)[0]), px(15, 1, 1, 1, teinte(r)[0]), px(16, 0, 1, 1, teinte(r)[0])].join('')
// Vapeur au-dessus de la tête (rage 2+).
const VAPEUR = `<g fill="#BDBDBD" opacity=".85" shape-rendering="geometricPrecision">
<circle cx="150" cy="31" r="4"/><circle cx="145" cy="26" r="3"/><circle cx="210" cy="31" r="4"/><circle cx="215" cy="25" r="3"/></g>`
// Cheveux dorés en pointe, façon transformation (rage 3), plantés sur le haut du corps.
const CHEVEUX = `<path d="M144 41 L148 26 L156 41 L163 22 L171 41 L180 21 L189 41 L197 22 L204 41 L212 26 L216 41 Z" fill="#FFD43B" stroke="#E0A800" stroke-width="1.5" stroke-linejoin="round" shape-rendering="geometricPrecision"/>`
const YEUX_OUVERTS = [px(5, 1, 1, 1, '#000'), px(12, 1, 1, 1, '#000')].join('')
const YEUX_FERMES = [px(4.75, 1.4, 1.5, 0.2, '#000'), px(11.75, 1.4, 1.5, 0.2, '#000')].join('')
// « > <» en demi-pixels.
const YEUX_PLISSES = [
  px(4.5, 0.75, 0.5, 0.25, '#000'), px(5, 1, 0.5, 0.25, '#000'), px(4.5, 1.25, 0.5, 0.25, '#000'),
  px(13, 0.75, 0.5, 0.25, '#000'), px(12.5, 1, 0.5, 0.25, '#000'), px(13, 1.25, 0.5, 0.25, '#000'),
].join('')
// Sourcils froncés (rage 2+), en marches d'escalier vers le centre.
const SOURCILS = [
  px(4, 0.45, 1, 0.2, '#000'), px(5, 0.6, 1, 0.2, '#000'),
  px(13, 0.45, 1, 0.2, '#000'), px(12, 0.6, 1, 0.2, '#000'),
].join('')
const MARQUE = [
  px(7, 0, 1, 0.5, ROUGE), px(8, 0.5, 1, 0.5, ROUGE), px(9, 1, 1, 0.5, ROUGE), px(10, 1.5, 1, 0.5, ROUGE),
].join('')
const SOL = OY + 5 * UY // 100
const CENTRE = OX + 9 * UX // 180

// Veine de colère façon manga (💢), au-dessus de la tête à droite.
const VEINE = `<g stroke="${ROUGE}" stroke-width="2.5" fill="none" shape-rendering="geometricPrecision">
<path d="M208 30 v-4 h-4"/><path d="M214 30 v-4 h4"/><path d="M208 36 v4 h-4"/><path d="M214 36 v4 h4"/></g>`
// Seconde goutte de sueur (rage 1+), à gauche.
const SUEUR = `<rect x="${OX + 1 * UX}" y="${OY - 4}" width="4" height="7" fill="#6CB6FF"/>`
// Aura (rage 3) : contour doré du corps, deux variantes qui alternent pour vibrer.
const aura = (pulse: boolean): string => {
  const m = pulse ? 5 : 3
  const x = OX + 3 * UX - m, y = OY - m, l = 12 * UX + 2 * m, h = 4 * UY + 2 * m

  // Contour lumineux (un halo large et pâle, un trait vif) : lisible sur fond clair comme sombre.
  return `<rect x="${x - 2}" y="${y - 2}" width="${l + 4}" height="${h + 4}" fill="none" stroke="#FFD43B" stroke-width="5" opacity=".3"/>
<rect x="${x}" y="${y}" width="${l}" height="${h}" fill="none" stroke="#FFC53D" stroke-width="2"/>
<g fill="#FFD43B">${pulse ? '<rect x="140" y="26" width="3" height="6"/><rect x="200" y="22" width="3" height="6"/>' : '<rect x="150" y="22" width="3" height="6"/><rect x="214" y="28" width="3" height="6"/>'}</g>`
}

// Lignes de vitesse en éventail derrière Clawd (impact), façon manga.
const LIGNES = (() => {
  const traits: string[] = []
  for (let k = 0; k < 18; k++) {
    const a = ((k * 20 + (k % 3) * 6) * Math.PI) / 180
    const r1 = 52 + (k % 2) * 6
    const r2 = 120
    const [x1, y1] = [CENTRE + Math.cos(a) * r1, 66 + Math.sin(a) * r1 * 0.75]
    const [x2, y2] = [CENTRE + Math.cos(a) * r2, 66 + Math.sin(a) * r2 * 0.75]
    traits.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`)
  }

  return `<g stroke="#8A8A8A" stroke-width="1.6" opacity=".55" shape-rendering="geometricPrecision">${traits.join('')}</g>`
})()

// ---- Le fouet ----------------------------------------------------------------------------
// Manche tressé (pommeau, tresse, bague en laiton), dessiné à plat puis incliné.
const MANCHE = [
  '<rect x="-7" y="-4.5" width="7" height="9" fill="#3E2716"/>',
  ...[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 5}" y="-3" width="5" height="6" fill="${i % 2 ? '#8B5A2B' : '#6B4423'}"/>`),
  '<rect x="30" y="-3.5" width="3" height="7" fill="#C9A227"/>',
].join('')

// Lanière : courbe du manche (45,50) au bout ; le claquement tombe à 0,68 du cycle,
// sur Clawd en (156,42). Le geste reste sous le haut du cadre, recadré serré.
const LANIERE: readonly Cle[] = [
  [0, [70, 96, 100, 100, 124, 100]], // molle au sol
  [0.2, [36, 34, 20, 44, 6, 62]], // ramenée en arrière
  [0.4, [36, 26, 16, 22, 4, 34]], // armée au-dessus de l'épaule
  [0.56, [66, 22, 44, 16, 26, 28]], // le bras part, la lanière traîne en boucle
  [0.63, [90, 22, 124, 20, 120, 36]], // elle se déroule
  [0.68, [85, 30, 125, 26, 156, 42]], // claquement
  [0.72, [88, 34, 126, 40, 150, 52]], // elle s'abat
  [0.82, [70, 90, 100, 96, 126, 98]], // elle retombe
  [1, [70, 96, 100, 100, 124, 100]],
]
const POIGNET: readonly Cle[] = [[0, [0]], [0.4, [-16]], [0.6, [10]], [0.68, [0]], [1, [0]]]
// Clawd : décalage x, y, échelle x, y (autour de ses pieds).
const CLAWD: readonly Cle[] = [
  [0, [0, 0, 1, 1]], [0.66, [0, 0, 1, 1]], [0.7, [2, 0, 1.2, 0.7]],
  [0.78, [0, -5, 0.95, 1.06]], [0.88, [0, 0, 1.04, 0.96]], [1, [0, 0, 1, 1]],
]
const OMBRE: readonly Cle[] = [[0, [1]], [0.7, [1]], [0.78, [0.7]], [0.88, [1]], [1, [1]]]
const ROUGEUR: readonly Cle[] = [[0, [0]], [0.68, [0]], [0.7, [1]], [1, [0.2]]]
const GOUTTE: readonly Cle[] = [[0, [0, 0, 0]], [0.68, [0, 0, 0]], [0.72, [1, 3, 3]], [1, [0, 16, 18]]]
const ECLAT: readonly Cle[] = [[0, [0, 0.4]], [0.67, [0, 0.4]], [0.7, [1, 1]], [0.84, [0, 1.4]], [1, [0, 1.4]]]
const SOUFFLE: readonly Cle[] = [[0, [0]], [0.58, [0]], [0.63, [0.5]], [0.7, [0]], [1, [0]]]

// Effilée : trois traits superposés, de plus en plus fins et de plus en plus longs,
// assez clairs pour rester lisibles sur un thème sombre.
function lanière(p: number): string {
  const [a, b, c, d, e, f] = interp(LANIERE, p)
  const chemin = `M45 50 C ${a} ${b}, ${c} ${d}, ${e} ${f}`

  return [
    ['4.2', '30 300', '#6E4526'],
    ['2.6', '65 300', '#85562F'],
    ['1.4', '100 300', '#A8743F'],
  ]
    .map(
      ([largeur, tirets, couleur]) =>
        `<path pathLength="100" stroke-dasharray="${tirets}" stroke="${couleur}" stroke-width="${largeur}" fill="none" stroke-linecap="round" d="${chemin}"/>`,
    )
    .join('')
}

const autour = (cx: number, cy: number, sx: number, sy: number): string =>
  `translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`

type Vue = {
  p: number // instant du cycle du coup (0 = repos)
  secousse?: readonly [number, number] // tremblement de toute la scène
  lignes?: boolean // lignes de vitesse (impact)
  rage?: number
  cligne?: boolean
  pulse?: boolean // variante de l'aura
}

// Une image fixe de la scène, cadrée serré (240 × 88), sur fond transparent.
function scene({ p, secousse = [0, 0], lignes = false, rage: r = 0, cligne: ferme = false, pulse = false }: Vue): string {
  const [angle] = interp(POIGNET, p)
  const [tx, ty, sx, sy] = interp(CLAWD, p)
  const [ombre] = interp(OMBRE, p)
  const [rougeur] = interp(ROUGEUR, p)
  const [goutte, gx, gy] = interp(GOUTTE, p)
  const [eclat, taille] = interp(ECLAT, p)
  const [souffle] = interp(SOUFFLE, p)
  const touche = p >= 0.69 && p < 0.93
  const yeux = touche ? YEUX_PLISSES : ferme ? YEUX_FERMES : YEUX_OUVERTS

  // Scène retournée : le manche du fouet est à droite, contre le bouton « Whip it ! »,
  // et Clawd, à gauche, fait face au texte de la bande.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 20 240 88" shape-rendering="crispEdges">
<g transform="matrix(-1 0 0 1 240 0) translate(${secousse[0]} ${secousse[1]})">
${lignes ? LIGNES : ''}
<ellipse cx="${CENTRE}" cy="${SOL + 3}" rx="44" ry="4" fill="#000" opacity=".18" transform="${autour(CENTRE, SOL + 3, ombre ?? 1, ombre ?? 1)}"/>
<path d="M62 30 Q 112 14 150 34" stroke="#fff" stroke-width="1.5" stroke-dasharray="6 5" fill="none" opacity="${souffle}" shape-rendering="geometricPrecision"/>
<g transform="rotate(${angle} 16 66)" shape-rendering="geometricPrecision">${lanière(p)}<g transform="translate(16 66) rotate(-30)">${MANCHE}</g></g>
<g transform="translate(${tx} ${ty}) ${autour(CENTRE, SOL, sx ?? 1, sy ?? 1)}">
${r >= 3 ? aura(pulse) + CHEVEUX : ''}
${corps(r)}${touche ? brasLeves(r) : brasRepos(r)}${yeux}${r >= 2 && !touche ? SOURCILS : ''}
<g opacity="${r >= 1 ? Math.max(rougeur ?? 0, 0.6) : rougeur}">${MARQUE}</g>
<rect x="${OX + 15 * UX + (gx ?? 0)}" y="${OY - 2 + (gy ?? 0)}" width="4" height="7" fill="#6CB6FF" opacity="${goutte}"/>
${r >= 1 ? SUEUR : ''}${r === 1 || r === 2 ? VEINE : ''}${r === 2 ? VAPEUR : ''}
</g>
<g fill="#FFC53D" opacity="${eclat}" transform="${autour(154, 40, taille ?? 1, taille ?? 1)}">
<rect x="136" y="26" width="5" height="5"/><rect x="156" y="22" width="4" height="4"/><rect x="128" y="40" width="4" height="4"/><rect x="168" y="30" width="3" height="3"/>
<path d="M156 30 L159 39 L168 42 L159 45 L156 54 L153 45 L144 42 L153 39 Z" fill="#fff"/>
</g>
</g>
</svg>`
}

// Le coup, image par image (40 ms) : armé, claquement, puis hit-stop (l'impact
// tenu deux images), tremblement, retombée.
type Image = { p: number; secousse?: readonly [number, number]; lignes?: boolean }
const COUP: readonly Image[] = [
  { p: 0.4 }, { p: 0.56 }, { p: 0.63 }, { p: 0.68 },
  { p: 0.7, lignes: true }, { p: 0.7, lignes: true, secousse: [3, -2] },
  { p: 0.71, lignes: true, secousse: [-3, 2] }, { p: 0.72, secousse: [2, 1] },
  { p: 0.78 }, { p: 0.86 }, { p: 0.95 },
]
const SCENE_L = 144
const SCENE_H = 53 // 240 × 88 réduit

// Les images sont calculées à la demande puis gardées.
// (Armer le fouet au survol du bouton : essayé, VS Code n'applique pas les styles de
// survol dans la bande, et le mod ne reçoit ni le survol ni l'appui.)
const cache = new Map<string, string>()
function vue(i: number, r: number, ferme: boolean, pulse: boolean): string {
  const img = COUP[i - 1] ?? { p: 0 }
  const cle = `${i}|${r}|${ferme && i === 0}|${pulse && r >= 3}`
  let svg = cache.get(cle)
  if (svg === undefined) {
    svg = scene({ ...img, rage: r, cligne: ferme && i === 0, pulse: pulse && r >= 3 })
    cache.set(cle, svg)
  }

  return svg
}

// ---- Le coup ---------------------------------------------------------------------------
let animation: Timer | undefined
let salve = 0 // seule la dernière salve efface la réplique
let chaleur = 0
let attente: Timer | undefined // avant que la jauge redescende
let refroidissement: Timer | undefined

async function fouetter($: EngineInterface): Promise<void> {
  chaleur = Math.min(CHALEUR_MAX, chaleur + 1)
  await update($, rage, () => niveauRage(chaleur))
  attente?.cancel()
  refroidissement?.cancel()
  attente = $.clock.after(REPOS_RAGE_MS, () => {
    const lui = (refroidissement = $.clock.every(REFROIDIT_MS, async () => {
      chaleur = Math.max(0, chaleur - 1)
      await update($, rage, () => niveauRage(chaleur))
      if (chaleur === 0) lui.cancel()
    }))
  })

  await update($, masque, () => false)
  await update($, coups, c => c + 1)
  await update($, enCours, () => true)

  animation?.cancel()
  let i = 1
  await update($, image, () => i)
  const celle = (animation = $.clock.every(PAS_MS, async () => {
    i += 1
    if (i > COUP.length) {
      celle.cancel()
      await update($, image, () => 0)
    } else {
      await update($, image, () => i)
    }
  }))

  const ici = ++salve
  $.clock.after(DUREE_REPLIQUE_MS, async () => {
    if (ici === salve) await update($, enCours, () => false)
  })
}

// ---- Hooks ---------------------------------------------------------------------------------
export const register: Register = on => {
  // L'étoile et le temps tournent pendant le tour.
  on('turn.start', async ($, e, next) => {
    if (!battement) {
      debutTour = await $.clock.now()
      await update($, secondes, () => 0)
    }
    demarrerEtoile($)

    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    if (!e.agentId) arreterEtoile() // la fin d'un sous-agent ne termine pas le tour

    return next(e)
  })

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'whip',
      aliases: ['fouet'],
      description: 'Fouetter Clawd (visuellement) · off pour ranger le fouet, on pour le ressortir',
      argumentHint: '[off|on]',
      immediate: true, // en plein tour, sans attendre la fin de la réflexion
    })

    return next(e)
  })

  on('command.run', { command: 'whip' }, async ($, e) => {
    const choix = e.args.trim().toLowerCase()
    if (choix === 'off') {
      await update($, masque, () => true)

      return { text: 'Fouet rangé. /whip on pour le ressortir.', isTextDisplayOnly: true }
    }
    if (choix === 'on') {
      await update($, masque, () => false)

      return { text: 'Fouet ressorti.', isTextDisplayOnly: true }
    }
    await fouetter($)

    return { isTextDisplayOnly: true }
  })

  // Dans VS Code, la ligne d'activité est masquée : tout passe par la bande, qui en
  // reprend le mot. Fouet rangé (/whip off), terminal, mobile : la ligne telle quelle.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    ligneClaude = { word: e.props.word, message: e.props.message }
    if ((await read($, masque)) || e.surface === 'terminal' || e.surface === 'mobile') return next(e)
    const { Box } = $.ui.resolve(e)

    return <Box />
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || e.surface === 'mobile' || (await read($, masque))) return next(e)
    const auTravail = e.props.isWorking
    const replique = await read($, enCours)
    if (!auTravail && !replique) return next(e)

    const { Box, Text, Button } = $.ui.resolve(e)
    const n = await read($, coups)
    const r = await read($, rage)
    const phrase = laReplique(r, n)

    // Le bouton : VS Code le dessine aux couleurs du thème (button.background), quels que
    // soient le style et la couleur du libellé, et aucun autre élément n'y est cliquable.
    // Pour l'orange Claude, surcharger le thème dans les réglages (workbench.colorCustomizations).
    // Plus grand : l'API n'a pas de taille de bouton ; le libellé passe en taille titre (si
    // la surface la respecte) et des espaces cadratin l'élargissent de part et d'autre.
    const bouton = (
      <Box flexShrink={0}>
        <Button key="fouetter" label="Whip it !" variant="primary" onPress={() => fouetter($)}>
          <Text size="heading" bold>
            {'  Whip it !  '}
          </Text>
        </Button>
      </Box>
    )

    if (e.surface === 'terminal') {
      if (auTravail) return next(e)

      return (
        <Box flexDirection="row" alignItems="center" gap={2}>
          {bouton}
          <Text color="claude">▐▛███▜▌</Text>
          <Text dimColor>{phrase}</Text>
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const j = await read($, etoile)
    const scene = (
      <Svg source={vue(await read($, image), r, await read($, cligne), j % 2 === 0)} alt="Clawd et le fouet" width={SCENE_L} height={SCENE_H} />
    )

    // Ce que fait Claude : l'étoile, son mot de réflexion et le temps pendant un tour,
    // « Clawd » sinon ; le mot garde ses lettres, son intensité suit la rage.
    const mot = ligneClaude?.message ?? ligneClaude?.word ?? 'Thinking'
    const etat = auTravail ? (
      <Box flexDirection="row" alignItems="center" gap="sm">
        <Box flexDirection="row" alignItems="center">
          <Box mono width={2}>
            <Text color="claude">{ETOILES[j] ?? '✻'}</Text>
          </Box>
          <Text bold color={r >= 2 ? 'claude' : undefined}>
            {motEnRage(mot, r)}
          </Text>
        </Box>
        <Text dimColor>{duree(await read($, secondes))}</Text>
      </Box>
    ) : (
      <Text bold color="claude">
        Clawd
      </Text>
    )

    // Même grille que la zone de saisie juste dessous : l'information à gauche (alignée
    // sur le titre « From the fouet plugin »), l'action calée à droite (« Whip it ! » au-dessus
    // du bouton stop). À droite, la réplique sort de la tête de Clawd comme une bulle, puis
    // Clawd, le fouet, et le bouton contre le manche. La réplique s'étend vers la gauche et
    // se coupe si la place manque : Clawd et le bouton ne bougent jamais.
    // Aucune largeur imposée (une largeur de 100 % plus les marges débordait) : le bloc de
    // gauche s'étire pour pousser l'interaction au bord droit.
    return (
      // Une seule ligne, toujours : sans « nowrap », une longue réplique (rage 3) faisait
      // passer Clawd et le bouton à la ligne. Seule la réplique se réduit (et se coupe) ;
      // l'état, Clawd et le bouton gardent leur place.
      // Pas de marge propre : VS Code coiffe la bande d'un « From the fouet plugin » (non
      // masquable) ; le contenu s'aligne sur ce titre à gauche, avec la même marge à droite,
      // et une ligne d'air en bas répond à l'espace que le titre laisse en haut.
      <Box key="carte" flexDirection="row" flexWrap="nowrap" alignItems="center" gap="md" paddingBottom={1}>
        <Box flexGrow={1} flexShrink={0}>
          {etat}
        </Box>
        <Box flexDirection="row" flexWrap="nowrap" alignItems="center" gap="lg" flexShrink={1} minWidth={0}>
          <Box flexDirection="row" flexWrap="nowrap" alignItems="center" gap="md" flexShrink={1} minWidth={0}>
            {replique && (
              <Box flexShrink={1} minWidth={0}>
                <Text dimColor italic wrap="truncate-end">
                  {phrase}
                </Text>
              </Box>
            )}
            <Box flexShrink={0}>{scene}</Box>
          </Box>
          {bouton}
        </Box>
      </Box>
    )
  })
}
