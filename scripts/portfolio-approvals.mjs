// The single public approval policy for the portfolio. Nothing renders without
// an entry here: `<product>/<platform>` availability records, `myram/sync-pair`,
// and `<product>/showcase` media groups. Each value binds the exact
// activation digest (SHA-256, see portfolio.mjs) and the renewal conditions it was
// granted under. Approvals have no time expiry: they stay valid only while
// every renewal condition is unchanged (see portfolio.mjs), and a change to any
// of them requires a new reviewed approval. Editing portfolio-content.json
// alone cannot activate or change anything public. Never commit private
// evidence, paths, credentials, or raw captures.
//
// Showcase approvals: operator-reviewed media from the PR #65 catalog
// (SHA-256 5aa1d0b2...1528), retained by the operator on 2026-12-23 after
// requalification (five metadata-stripped PNG fallbacks decode pixel-identical)
// and bound to the private inventory commitments.
//
// 2026-12-27 (PR #65 independent review, P1): the digests were recomputed because
// they now bind the exact published output: the product's page, the home page and
// every stylesheet and other file those pages load. For Lifeline that is the
// whole page, including its hand-written text. The published pages, media,
// platform records, claims and inventory commitments are unchanged. Recomputing
// a digest (node scripts/portfolio.mjs --digests) does not authorize anything:
// the operator's authorization is recorded on PR #65.
//
// 2026-12-28 (NORD-4): first availability records. Timerline for iOS is public on
// the App Store; MyRAM for iOS and macOS is in restricted testing. The home page
// changed, so every showcase digest was recomputed. Media is unchanged; the
// Timerline and MyRAM inventory commitments were renewed for the new access.
//
// 2026-12-28 (NORD-4): the Timerline iPhone video and countdown screenshot were
// replaced with a recording of the released LCD-style display. Only the two
// Timerline digests change.
// 2026-12-29: owner approved homepage copy and waived separate digest sign-off
// and approval verification for this wording-only change. No media, availability,
// claim or inventory commitment changed.
//
// 2027-01-01 (NORD-7): the home page gained a section, and the Timerline page a
// link under Android, that lead to the beta signup page. Every approval binds the
// home page, so all nine digests change. The owner approved the content and
// authorized these digests once an independent recomputation from the generated
// files matched them, which it did. No media, availability, claim or inventory
// commitment changed.
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
const RECORD_RENEWAL = Object.freeze(['record-content', 'associated-claims', 'build-provenance', 'distribution-eligibility']);
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: '531a74ecd9e9e0e74df6cd68a3c858f568f3086f9c1608de72738fffc45ab22e', conditions: SHOWCASE_RENEWAL }),
  'timerline/ios': Object.freeze({ sha256: 'bd70f75bae94fe335bcd5efd90a716eb4fa9fb8fb70ae6375303d7ce2bb5aadc', conditions: RECORD_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: '454e30b805ac33fd2a93f221eff751e8a09a780b2159905ec43333d7d66d3cd1', conditions: SHOWCASE_RENEWAL }),
  'myram/ios': Object.freeze({ sha256: 'f9d419983a8a3685ce5e3634516f71df6b9062c19ec95c10ea0a2aa5304a7cd8', conditions: RECORD_RENEWAL }),
  'myram/macos': Object.freeze({ sha256: 'be403d335aa53a3aebbb36f8498a78978df2313960d38736e67fe981931eb074', conditions: RECORD_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: 'eb2f9e18a206a733f1fb68f2ddc13d12d7c95835e602b9c96a018d26f3ee34c2', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: 'c3612d3c34a7175966bf9e90a034ef32316ecfe0d839ba5d6ce6e34568c480c2', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: '6c38a6f8abef40dfcb15e6d6d3bb61a32b2e3fc9693846347b53aa52afb6a0fc', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: '3b2e0df4fdde456f753f0111b6a6a7be16937fb3c1ad0b70697123a59afb9ca3', conditions: SHOWCASE_RENEWAL })
});
