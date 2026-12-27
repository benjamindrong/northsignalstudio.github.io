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
// and bound to the private inventory commitments. No availability record is approved.
//
// 2026-12-27 (PR #65 independent review, P1): the digests were recomputed because
// they now bind the exact published output: the product's page, the home page and
// every stylesheet and other file those pages load. For Lifeline that is the
// whole page, including its hand-written text. The published pages, media,
// platform records, claims and inventory commitments are unchanged. Recomputing
// a digest (node scripts/portfolio.mjs --digests) does not authorize anything:
// the operator's authorization is recorded on PR #65.
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: '7139d16fb570825f1c0b98ca2c5a4de97069592dc66e43bf81ce98786c998ff6', conditions: SHOWCASE_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: 'b8622ebc5a1cf5984e84d9fc266b42ff253799f2a87f0e09de0f9ba2ff762e09', conditions: SHOWCASE_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: 'c5773d88edad3d64a2038df83b171abd8b6396dabf9d4052ad0d4280b4da5abc', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: '8c2a8dde5694c63a3eaaf13864e1f4ff8746c4c37aa566fcc3ef9564ab189c2a', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: 'c5fae6f29f34266366b500b2b375f261df707195e81e1948f52eada2e13d7ca0', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: 'ad2b2a417bb43e789ab5325a35c6291d1e97f199aa32a525bce95af5c048d5fd', conditions: SHOWCASE_RENEWAL })
});
