# Whip Claude — whip Clawd in Claude Code

A purely visual mod for Claude Code: while Claude works, a card above the prompt shows Clawd (Claude Code's mascot) and a **Whip it !** button to whip him. Hit-stop, screen shake, manga speed lines; chained hits make him rage, all the way to golden hair. The mod changes nothing about what Claude does: nothing is sent to the conversation.

## Install

At the prompt of a Claude Code session in a terminal:

```
/plugin install whip --marketplace MiloChap/whip-claude
```

Answer `y` to add the marketplace, then press Enter to accept the suggested scope (user).

From a shell:

```
claude plugin install whip --marketplace MiloChap/whip-claude
```

In the Claude Desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `MiloChap/whip-claude`, then **Add plugin** and pick **whip**.

The mod is then active in every Claude Code session on the computer.

## Use

- While Claude works: click **Whip it !** (click fast to make him rage).
- `/whip`: whip him, even mid-turn.
- `/whip off`: put the whip away (Claude Code's normal display); `/whip on`: bring it back.

## Update

```
claude plugin update whip@whip-claude
```

## Remove

```
claude plugin uninstall whip@whip-claude
```

## Good to know

- Tested in VS Code; the desktop app and the terminal are supported, rendering may differ slightly.
- In VS Code, the button takes the theme's button colour. For Claude orange, add this to your settings (JSON):

  ```json
  "workbench.colorCustomizations": {
    "button.background": "#D77757",
    "button.hoverBackground": "#B85F43",
    "button.foreground": "#FFFFFF"
  }
  ```
