<h1 align="center">Whip Claude</h1>

<p align="center"><b>Whip Clawd, Claude Code's mascot, while Claude works.</b></p>

<p align="center">
  <img src="media/whip.gif" alt="Clawd gets whipped four times and rages from calm to golden hair" width="600">
</p>

<p align="center">
  <a href="#install"><img src="https://img.shields.io/badge/Claude_Code-plugin-D77757" alt="Claude Code plugin"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

A purely visual mod for Claude Code: while Claude works, a card above the prompt shows Clawd and a **Whip it !** button to whip him. Hit-stop, screen shake, manga speed lines; chained hits make him rage, all the way to golden hair. The mod changes nothing about what Claude does: nothing is sent to the conversation.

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

## Make him rage

Click fast: each hit heats him up, and he cools down when you stop. His thinking word follows (`Cooking…` → `Cooking!` → `Cooking!!` → `COOKING!!`), and so does what he says.

<table>
  <tr>
    <td align="center"><img src="media/rage-0.png" alt="Calm Clawd" width="190"></td>
    <td align="center"><img src="media/rage-1.png" alt="Annoyed Clawd, sweating, with an anger vein" width="190"></td>
    <td align="center"><img src="media/rage-2.png" alt="Fuming Clawd, frowning, with steam" width="190"></td>
    <td align="center"><img src="media/rage-3.png" alt="Super Clawd, with golden hair and an aura" width="190"></td>
  </tr>
  <tr>
    <td align="center"><b>Calm</b><br><i>“It worked on my machine…”</i></td>
    <td align="center"><b>Annoyed</b><br><i>“Not the claws!”</i></td>
    <td align="center"><b>Fuming</b><br><i>“One more and I rewrite it in Rust.”</i></td>
    <td align="center"><b>Super Clawd</b><br><i>“THIS ISN’T EVEN MY FINAL FORM.”</i></td>
  </tr>
</table>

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

## License

[MIT](LICENSE)
