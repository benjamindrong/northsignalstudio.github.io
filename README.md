# Repository workflow status

[![Refresh GitHub PRs](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-github-prs.yml/badge.svg)](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-github-prs.yml)

[![Refresh Flight Control](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-jira-flight-control.yml/badge.svg)](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-jira-flight-control.yml)

# Portfolio verification

Local only; no GitHub Actions run these checks.

1. Enable the tracked pre-push hook once per clone. The private inventory lives in the durable evidence store, never in this repository:
   `node scripts/setup-git-hooks.mjs --inventory <Evidence>/NorthSignalStudio/<work-unit>/<run-id>/raw/private-inventory.json`
   The script sets `core.hooksPath=.githooks` and refuses to overwrite a different hooks path or disable existing hooks.
2. Every push then runs `node scripts/verify-portfolio.mjs --inventory <path>` on the exact pushed commit: generator, approval, media metadata, inventory, catalog, evidence-contract and route regression tests (no browser). The hook removes its temporary worktree on success, failure and interruption, and never touches another worktree.
3. Completion gate (required before review or merge readiness): commit the candidate, then from a clean checkout run
   `node scripts/verify-portfolio.mjs --inventory <path> --browser <Evidence>/NorthSignalStudio/<work-unit>/portfolio-browser-<UTC>-<hex>`
   It runs every scenario registered in `verification/ui-catalog.json` into a new sealed evidence run and validates it against the candidate SHA.

Approvals in `scripts/portfolio-approvals.mjs` have no time expiry. Each one binds its renewal conditions (media content, associated claims, build provenance, privacy classification, distribution eligibility). Changing any of them invalidates the approval until it is renewed with a new private inventory run. Associated claims include product copy, status wording and every fixed template text, so rewording any of them also invalidates the approvals. A platform without an approved availability record shows a neutral "not confirmed" status, unless the product's approved copy gives it a planned status.

The browser runner and the evidence validator both compare each captured accessibility tree with what the candidate's page requires: title, landmarks, headings, links, image text, video controls and transcripts.
