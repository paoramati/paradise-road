# Speed Racer: instructions for Claude

This is one of Zenon's games. Zenon is 11; his dad, Brandon, owns the repo. Assume Brandon is at the keyboard: he is a developer, so talk to him as one. When Zenon takes over, use the `zenon` skill (`/zenon`), which holds his way of working. If Brandon asks to set up a new game, follow `NEW-GAME.md`.

## The project

- The game is TypeScript in `src/`, built with Vite. `index.html` holds only the page markup. It is drawn with code, so there are no image files. New art is drawn with shapes.
- It starts as a small star-catching game. It is only a starting point: Zenon can turn it into any kind of game.
- `HACKING.md` explains the workflow. Read it at the start; it says which folder holds what. `IDEAS.md` is Zenon's wish list of ideas to come back to.
- Search `src/` for `TWEAK ME`. Those are the easiest places to change things. Add new ones as the game grows.
- `node dev.js` runs a local server that reloads the page on every save. It uses http://localhost:5173, or the next free port if another game is using that one. Check whether this game's server is already running. If not, start it in the background and give the address it printed.
- `node check.js` type-checks the code. Run it after every change.
- `npm test` builds the game and runs the quick browser tests in `tests/smoke.test.js`. If the game changes so a test no longer fits (say there is no Play button any more), update the test.

## Before saying it works

- Run `node check.js` and `npm test`. If either check fails, or the game shows a red error box, fix it before saying it works.
- Keep the game playable at all times. Do not leave it half-changed between replies.

## Rules for everyone

- `main` is protected: work on a branch, and changes reach `main` through a pull request Brandon reviews. `zenon-` branches are Zenon's; name Brandon's anything else.
- Keep the game suitable for a kid, with original names, characters, art and sounds.
- The game has no runtime dependencies. Vite, TypeScript and Playwright are approved development-only dependencies; keep them out of the game.

## Agent skills

### Issue tracker

GitHub Issues on `paoramati/speed-racer`, publicly visible: keep personal details about Zenon out of them. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
