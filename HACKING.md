# Working on the game

The game is TypeScript, built with Vite. You need Node 22 or newer. Run `npm install` once.

## The loop

1. In the project folder, run `node dev.js`
2. Open the address it prints (usually http://localhost:5173)
3. Edit a file in `src/` and save. The page reloads by itself.
4. If you make a mistake, a red box appears at the bottom of the game with the error.

## Good things to change first

Search `src/` for `TWEAK ME` (they are in `src/data/tuning.ts`). Change one number, save, and watch what happens.

## Where things are

| Folder         | What is in it                                         |
| -------------- | ----------------------------------------------------- |
| `src/data/`    | numbers and names                                     |
| `src/sim/`     | how the game plays                                    |
| `src/render/`  | drawing                                               |
| `src/ui/`      | score, messages, keyboard and touch, saved best score |
| `src/audio/`   | sounds                                                |
| `src/core/`    | canvas setup                                          |
| `src/types.ts` | what things in the game look like                     |
| `src/state.ts` | what is happening right now                           |

## Checks

```sh
node check.js   # type check
npm test        # build, then the browser tests (npx playwright install chromium, once)
```

## Sharing a change

Changes go on a branch and reach `main` through a pull request. GitHub then publishes the game. (With Claude, just say "share this with dad".)
