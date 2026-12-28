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
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
const RECORD_RENEWAL = Object.freeze(['record-content', 'associated-claims', 'build-provenance', 'distribution-eligibility']);
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: '5aa8132a26bf11c02177f4561cea589c1a9eae61654509aeedcf74e245d6607a', conditions: SHOWCASE_RENEWAL }),
  'timerline/ios': Object.freeze({ sha256: '5d6bbfc63cea0b654f1e5fee84bb6d41a4baba5a28e30e28f0de6e531a2a17d9', conditions: RECORD_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: 'b44cb779e1738eeae152192c368790404c472c8db92e9b1504e4149d1468ace6', conditions: SHOWCASE_RENEWAL }),
  'myram/ios': Object.freeze({ sha256: 'a20ed120860e92256c7a83c996e102cf66cb2691a3b68d5598717c1ac8701d5b', conditions: RECORD_RENEWAL }),
  'myram/macos': Object.freeze({ sha256: '31e5b5f5f9087e53a9792ac0d190f2b12b2bebc314e5f96aa3207e48dfa27a47', conditions: RECORD_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: '2521c0f3ae20a17d49dd79daf6e2e8c1d3189d4321dd269fe22e988963ba39ac', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: '9907bc18075af51d7424601aaab0bb4f2413b91972e91b7da679a9df36a47a8b', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: 'ef31acea04aa5063583f85dfae86b32558831eb1ddb8b2ab5ae3395c2930626c', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: '30a330ff699190d672b2bf04cf653da7acdcc8bf45a933b5dc5df078ae6694f2', conditions: SHOWCASE_RENEWAL })
});
