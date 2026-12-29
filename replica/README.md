# IKIO × Replica Studio

Start with `python3 scripts/replica.py`. Each row identifies the role, its input, the work to do and the next reviewer. For one role use `python3 scripts/replica.py --role privacy`. Use `--kit /absolute/path/to/replica-studio` for the installed skill, its contrast check, references and checklist comparison. Add `--report /path/to/new-report.json` to create a local evidence sheet. Append findings there without committing sensitive data.

The role runner checks the structure, files and static preview constraints. A role assignment is an instruction for a coding assistant. The runner does not start remote AI services. Browser tests run in scripts/verify-catalog-browser.mjs alongside the existing project tests. Review each of the 45 prompts for the target surface, attach evidence or record why a check does not apply. Unknown field metrics, absent reviews and missing payment integrations remain unknown. Never substitute fixture results for a live release.

## Two targets

- Main application uses public/, src/server/ and the existing database and payment controls. Run the README checks. Use synthetic identities and disposable test databases.
- The public design demo lives in site/. Preview with `python3 -m http.server 8000 --directory site`. Only the files listed in replica/pages.json belong at the root of gh-pages. Preserve relative URLs. No API keys, login, account forms or transactions. Demo state is browser-local. Do not publish reports.

## Release and rollback

Run both local checks in AGENTS.md. Inspect the Chromium and persistence jobs. After approval, create a new tree from the allowlisted site files of the tested main commit and publish it as a fast-forward commit on gh-pages. Verify the deployed files against main, check the Pages job, then test https://keshavs40344.github.io/JIKIO-MBNIJ/ including a bag change and reload. To roll back, create a fresh commit from the previous known-good Pages tree. Keep unrelated commits intact. The two branches do not automatically synchronize.
