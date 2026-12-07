// Valeurs séparées : chaque minuteur (coup, rage, réplique, étoile) écrit la sienne sans
// attendre les autres. Regroupées, elles se disputaient les écritures (essai retiré).
export type Coups = number

declare module 'claude-code' {
  interface PluginState {
    fouet: {
      coups: Coups
      enCours: boolean
      image: number
      etoile: number
      secondes: number
      cligne: boolean
      rage: number
      masque: boolean
    }
  }
}
