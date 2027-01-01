# Repository workflow status

[![Refresh GitHub PRs](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-github-prs.yml/badge.svg)](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-github-prs.yml)

[![Refresh Flight Control](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-jira-flight-control.yml/badge.svg)](https://github.com/benjamindrong/northsignalstudio.github.io/actions/workflows/refresh-jira-flight-control.yml)

# Verification

All tests run locally. GitHub Actions only refreshes and publishes the dashboard data, checking each encrypted snapshot before it is published. GitHub Pages publishes `main`.

| Level | Command | What it does |
| --- | --- | --- |
| Pre-push | automatic after `node scripts/setup-git-hooks.mjs` | `git diff --check` on the pushed commits. No tests, browser or private files. |
| Focused | `node scripts/verify-portfolio.mjs --focused` | Runs the checks affected by your changes, including uncommitted ones. |
| Completion | `node scripts/verify-portfolio.mjs --completion` | Runs every outstanding check for a clean commit before review or merge. |

**Hook.** Run the setup once per clone, and again when `scripts/pre-push` changes. It installs a copy in the clone's shared hooks directory and removes the old `core.hooksPath=.githooks` setting, so older branches use the same hook. It never overwrites another hook.

**Selection.** `CHECKS` in `scripts/verify-portfolio.mjs` lists each check and the files it reads; imported modules are added automatically. Changes are compared with the merge base of `origin/main` (`--baseline <ref>` overrides it). The output gives the reason each check ran or did not. A changed file that no check covers blocks completion until it is classified. A documentation change runs nothing.

**Private inventory.** Needed only when portfolio content or approvals change. Pass `--inventory <Evidence>/NorthSignalStudio/<work-unit>/<run-id>/raw/private-inventory.json`, or set it once with `git config portfolio.privateInventory <path>`.

**Portfolio browser evidence.** When the portfolio pages or their browser scenarios are affected, completion needs one of:

- `--evidence <run-dir>`: an earlier sealed run. It is accepted only if it is intact and passed, no file it depends on has changed since its commit, and Chrome, the operating system and Node are the same. The run keeps its original commit and hashes. Runs sealed before these conditions were recorded are not reusable.
- `--browser <Evidence>/NorthSignalStudio/<work-unit>/portfolio-browser-<UTC>-<hex>`: a new sealed run for this commit. The work unit is a ticket or pull request key such as `NORD-4` or `PR-67`.

Run the same check under the same conditions at most three times in total. After that, change the hypothesis or report the blocker.

## Tests

Run any of these alone with `node <script>` (or `python3` for `.py`).

| Script in `scripts/` | Purpose |
| --- | --- |
| `test-portfolio-browser.mjs <run-dir>` | Seven portfolio scenarios in Chrome: desktop, two narrow widths, mobile, keyboard, media and availability. Eight beta signup scenarios: links, three widths, keyboard, signup, sends nothing and no JavaScript. Seals screenshots and accessibility trees. |
| `test-beta.mjs` | Beta signup message, email link, entry checks and page policy |
| `test-dashboard-work-items-browser.mjs` | Dashboard and Display Mode in Chrome, using the production page |
| `test-benchmark-review-disclosure-browser.py` | Benchmark Review idea backlog stays open or closed across refreshes, in Chrome |
| `test-native-benchmark-review-browser.mjs` | Native Benchmark Review renders and a Jira source is refused, in Chrome |
| `test-portfolio.mjs`, `test-portfolio-showcase.mjs` | Page generator, approvals and media privacy rules |
| `portfolio.mjs --check`, `portfolio-published.mjs` | Published pages match the generator and the approvals |
| `test-portfolio-inventory.mjs`, `portfolio-inventory.mjs <path>` | Media provenance and the private inventory |
| `test-portfolio-evidence.mjs`, `test-ui-catalog.mjs`, `ui-catalog.mjs` | Evidence integrity and browser scenario registration |
| `test-studio-homepage.mjs`, `test-studio-appearance.mjs` | Home page, branding, and light and dark contrast |
| `test-review-pages.mjs`, `test-public-product-names.mjs` | Unlisted review pages and product names |
| `test-lifeline-ios-associated-domains.mjs`, `test-web-app-icon.mjs` | iOS associated domains and dashboard icon |
| `test-dashboard-theme.mjs`, `test-dashboard-work-items.mjs`, `test-dashboard-work-relationships.mjs`, `test-dashboard-refresh.mjs` | Dashboard theme, work items, links, refresh health and workflow publishing safety |
| `test-benchmark-registry.mjs`, `test-benchmark-review-presentation.mjs`, `test-benchmark-review-seams.mjs`, `test-native-benchmark-review.mjs`, `test-home24-hardening.mjs` | Benchmark Review data, display and authority rules |
| `refresh-github-prs.mjs`, `refresh-jira-flight-control.mjs`, `verify-github-repository-coverage.mjs`, each with `--self-test` | Data refresh logic, without network access |
| `test-git-hooks.mjs`, `test-verify-portfolio.mjs` | The hook, check selection and evidence reuse |

# Beta signup

`/beta/` recruits Timerline Android testers by email. The page writes a message that the visitor sends from their own email app, or copies. It sends and stores nothing, and its content security policy blocks network requests and form submissions. It is outside the portfolio approvals, but the links to it on the home and Timerline pages are inside them. The owner's checklist is in `docs/beta-testing.md`.

# Portfolio approvals

Approvals in `scripts/portfolio-approvals.mjs` have no time expiry. Each one binds its renewal conditions (media content, associated claims, build provenance, privacy classification, distribution eligibility). Changing any of them invalidates the approval until it is renewed with a new private inventory run. Each approval also binds the exact bytes of the finished files: the product's whole page, the whole home page, and every stylesheet, icon and other file those pages load. For Lifeline that includes the hand-written text. A change to the home page, a shared stylesheet or an icon therefore needs all of them renewed.

`node scripts/portfolio-published.mjs` compares the seven pages on disk with the approvals. It does not use the generator, so it does not matter where a change was made. `scripts/test-portfolio-showcase.mjs` repeats the comparison without using that checker. Pages and stylesheets may use only the tags, attributes and CSS features listed in the checker; anything else fails, including scripts, frames, external files and unlisted ways to load a file.

**Limits.** These checks cover the seven portfolio pages and what they load, not the rest of the site. They catch a change whose approvals were not updated, but they cannot tell who approved it: recording new digests in `scripts/portfolio-approvals.mjs` is enough to get past them. Sign-off is therefore a comparison, made in review, of every digest in that file with the ones the owner authorized.

To renew: make the change, run `node scripts/portfolio.mjs --digests` to see the digests it needs, have the owner authorize them, record them in `scripts/portfolio-approvals.mjs`, then run `node scripts/portfolio.mjs --write`. Printing or recording a digest is not authorization.

A platform without an approved availability record shows a neutral "not confirmed" status, unless the product's approved copy gives it a planned status.

The browser runner and the evidence validator both compare each captured accessibility tree with what the candidate's page requires: its required landmarks, title, headings, links, image text, video controls and transcripts, with every control operable. The validator repeats all of it from the sealed trees.
