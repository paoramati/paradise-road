# Making a new game (for Brandon, or a Claude session he runs)

Ask Claude: "Read NEW-GAME.md in zenon-game-template and make a new game called ...". It needs a repo name (`NAME`, lower-case-with-dashes) and a title. These steps need Brandon's GitHub sign-in (`gh auth status`).

1. Create the repo from the template and clone it next to the other projects:
   `gh repo create paoramati/NAME --template paoramati/zenon-game-template --public --clone`
2. Turn on GitHub Pages, built by Actions:
   `gh api -X POST repos/paoramati/NAME/pages -f build_type=workflow`
3. Protect `main` (pull request with code-owner review, `syntax` check, no force-push or delete). Save this as `ruleset.json` outside the repo and run
   `gh api -X POST repos/paoramati/NAME/rulesets --input ruleset.json`
   ```json
   {
     "name": "Main",
     "target": "branch",
     "enforcement": "active",
     "conditions": {
       "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] }
     },
     "rules": [
       { "type": "deletion" },
       { "type": "non_fast_forward" },
       {
         "type": "pull_request",
         "parameters": {
           "required_approving_review_count": 0,
           "dismiss_stale_reviews_on_push": false,
           "require_code_owner_review": true,
           "require_last_push_approval": false,
           "required_review_thread_resolution": false
         }
       },
       {
         "type": "required_status_checks",
         "parameters": {
           "strict_required_status_checks_policy": false,
           "required_status_checks": [{ "context": "syntax" }]
         }
       }
     ]
   }
   ```
4. On a branch: put the title in `index.html` (`<title>` and `<h1>`), the name in `package.json` (then `npm install`, which updates `package-lock.json`) and the top of `README.md` and `CLAUDE.md`. Delete this file. Open a pull request and merge it; that also publishes the game to https://paoramati.github.io/NAME/.
5. Run `npm test` once (`npx playwright install chromium` first, if asked).
