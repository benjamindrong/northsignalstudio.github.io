# Repository workflow status

[![Refresh GitHub PRs](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-github-prs.yml/badge.svg)](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-github-prs.yml)

[![Refresh Flight Control](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-jira-flight-control.yml/badge.svg)](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-jira-flight-control.yml)

# Portfolio verification

Local only; no GitHub Actions run these checks.

1. Enable the tracked pre-push hook once per clone. The private inventory lives in the durable evidence store, never in this repository:
   `node scripts/setup-git-hooks.mjs --inventory <Evidence>/NorthSignalStudio/<work-unit>/<run-id>/raw/private-inventory.json`
   The script sets `core.hooksPath=.githooks` and refuses to overwrite a different hooks path or disable existing hooks.
2. Every push then runs `node scripts/verify-portfolio.mjs --inventory <path>` on the exact pushed commit: generator, approval, media metadata, inventory, catalog, evidence-contract and route regression tests (no browser). The hook removes its temporary worktree on success, failure and interruption, and never touches another worktree or repository.
3. Completion gate (required before review or merge readiness): commit the candidate, then from a clean checkout run
   `node scripts/verify-portfolio.mjs --inventory <path> --browser <Evidence>/NorthSignalStudio/<work-unit>/portfolio-browser-<UTC>-<hex>`
   It runs every scenario registered in `verification/ui-catalog.json` into a new sealed evidence run and validates it against the candidate SHA.

Approvals in `scripts/portfolio-approvals.mjs` have no time expiry. Each one binds its renewal conditions (media content, associated claims, build provenance, privacy classification, distribution eligibility). Changing any of them invalidates the approval until it is renewed with a new private inventory run. Each approval also binds the exact published bytes: the product's whole page, the whole home page, and every stylesheet, icon and other file those pages load. For Lifeline that includes the hand-written text. So any visible change needs renewed approvals, wherever it is made; a change to the home page or a shared stylesheet needs all of them. Published pages cannot contain scripts, frames or external files, and stylesheets cannot load other files, because an approval could not bind them.

To renew: make the change, run `node scripts/portfolio.mjs --digests` to see the digests it needs, have the operator authorize the change, record the digests in `scripts/portfolio-approvals.mjs`, then run `node scripts/portfolio.mjs --write`. Printing or recording a digest is not authorization.

A platform without an approved availability record shows a neutral "not confirmed" status, unless the product's approved copy gives it a planned status.

The browser runner and the evidence validator both compare each captured accessibility tree with what the candidate's page requires: its required landmarks, title, headings, links, image text, video controls and transcripts, with every control operable. The validator repeats all of it from the sealed trees.
