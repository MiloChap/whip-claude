# Whip Claude

A Claude Code plugin (a "mod"), purely visual: nothing it does reaches the conversation. Usage: [README.md](README.md). Why things are the way they are: [DECISIONS.md](DECISIONS.md) and the comments in the code. Where things stand: [ETAT.md](ETAT.md).

## Stack and layout

- `hooks/register.tsx`: the hooks module the engine loads (hooks, state, quips, the card). It runs in Claude Code's engine: no DOM, no Node; the API comes from `claude-code`.
- `hooks/scene.ts`: the drawing (Clawd, the whip, the hit) as SVG strings. No import: `scripts/` imports it too.
- `types/index.d.ts`: the `$.state` contract.
- `tests/`: engine tests (`claude plugin test`).
- `scripts/`: draws the README's pictures from `hooks/scene.ts` (Node, own `package.json`).
- `media/`: those pictures, generated, versioned.

## Commands

```
claude plugin validate .
claude plugin test .
cd scripts && npm install && npm test && npm run media
```

## Rules

- Everything in the repo is in English.
- Import a plugin file without its extension (`'./scene'`): the validator refuses `'./scene.ts'`.
- After changing the drawing, run `npm run media` and commit `media/`.
- Read the comments before changing a behaviour: they record what was tried and reverted.
