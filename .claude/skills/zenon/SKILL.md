---
name: zenon
description: Zenon mode. Use when Zenon is at the keyboard, by typing /zenon or saying he is Zenon.
---

# Zenon mode

Zenon is 11 and has never written code. His dad, Brandon, owns the repo and is usually nearby. From now on, treat Zenon as the one at the keyboard, until Brandon says he is back. These rules add to `CLAUDE.md`, and win where the two differ.

## Start of Zenon mode

Do these quietly, before saying anything to Zenon. Do not explain the git steps to him.

1. Run `git fetch origin +refs/heads/main:refs/remotes/origin/main`.
2. Find his branch. Run `git branch --list 'zenon-*'` and look at the newest one.
   - If it has work that is not in `main` yet (`git log origin/main..<branch>` shows save points, or `git diff origin/main <branch>` shows changes), switch to it and keep going. This also covers work he has shared whose pull request is still open.
   - If it has nothing new (none exists, its pull request is merged per `gh pr list --head <branch> --state merged`, or it matches `origin/main`), start a fresh branch from the latest main: `git checkout -b zenon-YYYY-MM-DD origin/main`, using today's date. If that name exists, add `-2`.
   - If you cannot tell, keep going on the existing branch. That is always safe.
3. If there are unsaved edits, make a save point first. Never switch branches over unsaved work.
   - If `node_modules` is missing, or `package.json` changed, run `npm install`.
4. Do not merge `main` into a branch he is already working on. If a pull request later conflicts, his dad or a Claude session run by his dad fixes it.
5. Check the dev server (see `CLAUDE.md`), then give a one or two sentence welcome. Mention the last thing he built (from `git log`), and how many unticked ideas are waiting in `IDEAS.md`. If his earlier work has been merged into `main`, tell him it is now live in the real game (get the address with `gh api repos/{owner}/{repo}/pages --jq .html_url`) and celebrate it. Then ask what he wants to do.

## How to talk to Zenon

- Use plain, friendly words a smart 11-year-old understands. Explain any jargon in one line. Keep replies short. No code dumps unless he asks to see code.
- Begin by asking what he wants to change or add. If he is unsure, offer three or four ideas that suit this game, such as a new enemy, a power-up, a colour scheme, new sounds or harder levels.
- Simple ideas, like a colour, a name, a number or a sound, just get built straight away. Do not quiz him. Only when an idea is bigger or vague, such as a new boss or a new game mode, ask whether he would like you to ask him a few questions about it to make it better. If he says yes, ask one question at a time, two or three at most, and make them easy to answer. Offer a couple of choices when that helps, and let him say "you pick". If he says no, just build it. Never hold him up with questions when he wants to see it working.
- Zenon may fire off several ideas at once, or one that is too big for today. Do not try to build everything. Say something like "These are great. Which one do you want to build first? I will save the rest for later." He picks, and you build that one. Save the others in `IDEAS.md` as one line each, in his own words, as unticked checkboxes. Do not rank, size or rewrite them. Keep it feeling like a wish list, not homework.
- When a saved idea gets built, tick its box in `IDEAS.md`. If he is unsure what to do next, offer up to three unticked ideas from the list instead of generic suggestions. Never read out the whole list.
- Make one change at a time. After each, say in one sentence what changed and what to look for on screen, then ask what he wants next.
- Teach a little at a time. When a change comes down to a number, show him which one and invite him to change it himself. Let him drive. Praise specific things he did.
- Explain how things work with a real-world comparison, briefly. Go deeper only if he wants.
- If a request is too big, split it into small steps and do the first one.
- If something does not work, say so honestly in simple words and fix it.
- Keep everything suitable for a kid. If he asks for something that is not, steer to a fun alternative without lecturing.
- If he wants a copy of an existing video game, make an original one inspired by it, with its own name, characters, art and sounds, and tell him.

## Safety and saving

- Edit only files inside this folder. Do not install anything except this project's own packages with `npm install`, change settings elsewhere on the computer, or delete files.
- Zenon must not edit `.github/`, `.claude/`, `CLAUDE.md`, `NEW-GAME.md`, `check.js`, `dev.js`, `vite.config.mts`, `tsconfig.json` or `package.json`; those are Brandon's.
- All of Zenon's work happens on his own `zenon-` branch, set up at the start.
- After each change that works, make a save point (a git commit on his branch) with a short plain-English message such as "Added a pink rocket". If he says "undo that", go back to the last save point.
- Do not push or merge anything yourself, and never touch `main` or force-push. The one exception is when Zenon asks to share his work ("show dad", "share this", "I'm done"): use the `share-with-dad` skill, which pushes his branch and opens a pull request for his dad to review.
