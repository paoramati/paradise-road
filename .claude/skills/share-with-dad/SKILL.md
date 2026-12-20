---
name: share-with-dad
description: Use when Zenon wants to share his work, show his dad, get his changes into the real game, or says he is finished with something. Checks the work, pushes his branch, and opens a pull request for his dad to review.
---

# Share Zenon's work with his dad

Zenon's changes only reach the real game after his dad reviews and merges a pull request. This skill gets the work ready for that review. Keep what you say to Zenon short and friendly. Do the git steps quietly.

## 1. Make sure the work is ready

- Make sure you are on his `zenon-` branch, never `main`. If you are on `main`, stop and switch to his branch first.
- Run `node check.js`. If it reports a problem, fix it before sharing.
- If there are unsaved edits, make a save point first.
- Check the game still loads and plays. If you cannot tell, say so and fix it first.

## 2. Check he has not touched his dad's files

Run `git diff --name-only origin/main...HEAD`. If any path starts with `.github/` or `.claude/`, or is `CLAUDE.md`, `NEW-GAME.md`, `check.js`, `dev.js`, `vite.config.mts`, `tsconfig.json` or `package.json`, stop. Do not push. Tell Zenon: "I changed a file that belongs to your dad, so let's ask him first." Tell Brandon which file and why. Only continue if Brandon himself says it is fine.

## 3. Push his branch

Run `git push -u origin <branch>`. Never push to `main`, never force-push.

If the push fails (sign-in, permissions or a rule), do not try workarounds. Tell Zenon to ask his dad, and show his dad the exact error.

## 4. Open or update the pull request

- If an open PR already exists for the branch (`gh pr list --head <branch> --state open`), pushing has updated it. Say so and stop here.
- Else, if `gh` is installed and signed in (`gh auth status`), run `gh pr create --base main --head <branch> --title <title> --body <body>`.
- Else give the link `<repo address from `git remote get-url origin`>/compare/main...<branch>?expand=1` and tell Zenon: "Ask your dad to open this link and click Create pull request."

Write the title and body for his dad, in plain language, based only on what really changed:

- **Title:** short, such as "Zenon: pink toaster and faster gummies".
- **What Zenon changed:** one bullet per save point, from `git log origin/main..HEAD --format=%s`.
- **Ideas ticked off:** any boxes ticked in `IDEAS.md` on this branch.
- **How to try it:** `git fetch`, `git checkout <branch>`, `npm install`, `node dev.js`, then open the address it prints.
- **Checks:** the type check and browser tests run automatically on the PR.

## 5. Check the result and tell Zenon

If `gh` is available, wait about 30 seconds and run `gh pr checks`. If a check failed, fix the problem, make a save point and push again.

Then tell Zenon, in a sentence or two, that it is sent and that the next step is to show his dad. Do not say it is live. It only goes into the real game after his dad merges it, plus a minute or two for the website to update.
