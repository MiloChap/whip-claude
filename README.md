# Fouet — fouetter Clawd dans Claude Code

Un mod purement visuel pour Claude Code : pendant que Claude travaille, une carte au-dessus de la zone de saisie montre Clawd (la mascotte de Claude Code) et un bouton **Whip it !** pour le fouetter. Hit-stop, secousse, lignes de vitesse ; des coups enchaînés le mettent en rage (jusqu'aux cheveux dorés). Le mod ne change rien à ce que fait Claude : rien n'est envoyé dans la conversation.

## Installer

À l'invite d'une session Claude Code dans un terminal :

```
/plugin install fouet --marketplace MiloChap/whip-claude
```

Répondre `y` pour ajouter la marketplace, puis valider la portée proposée (utilisateur) avec Entrée.

Depuis un shell :

```
claude plugin install fouet --marketplace MiloChap/whip-claude
```

Dans l'application Claude Desktop, où `/plugin` ne fonctionne pas : cliquer sur **+** à côté de la zone de saisie, puis **Plugins**, **Add marketplace** avec `MiloChap/whip-claude`, puis **Add plugin** et choisir **fouet**.

Le mod est alors actif dans toutes les sessions Claude Code de l'ordinateur.

## Utiliser

- Pendant que Claude travaille : cliquer sur **Whip it !** (cliquer vite pour le mettre en rage).
- `/whip` (ou `/fouet`) : fouetter, même en plein travail.
- `/whip off` : ranger le fouet (affichage normal de Claude Code) ; `/whip on` : le ressortir.

## Retirer

```
claude plugin uninstall fouet@mods-perso
```

## Bon à savoir

- Testé dans VS Code ; l'application de bureau et le terminal sont pris en charge, le rendu peut légèrement différer.
- Dans VS Code, le bouton prend la couleur des boutons du thème. Pour l'avoir orange Claude, ajouter dans les réglages (JSON) :

  ```json
  "workbench.colorCustomizations": {
    "button.background": "#D77757",
    "button.hoverBackground": "#B85F43",
    "button.foreground": "#FFFFFF"
  }
  ```
