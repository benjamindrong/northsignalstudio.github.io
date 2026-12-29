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
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
const RECORD_RENEWAL = Object.freeze(['record-content', 'associated-claims', 'build-provenance', 'distribution-eligibility']);
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: '27a2dfd0e6075832beb59dada9673dada467e5598ec6d6a465051ada68af95bc', conditions: SHOWCASE_RENEWAL }),
  'timerline/ios': Object.freeze({ sha256: '4e9202e7a52b80288172ad2b569259b420ae49b6bce5f04a0f3619416c20a205', conditions: RECORD_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: '8ddd69e2416a5ab0af9295143d07d5a5968fd7dfe95dfed017287a61f826af52', conditions: SHOWCASE_RENEWAL }),
  'myram/ios': Object.freeze({ sha256: 'e6278a1cb870209f94e5cdd40dfa83af724161d742729afad2576a8d4933dec9', conditions: RECORD_RENEWAL }),
  'myram/macos': Object.freeze({ sha256: '5cb900b407bdba474047bae4013be6d1d1f1de6231c177b7cdc4cb710d7d1ec6', conditions: RECORD_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: 'ade55d55d2b464284ad444518aa39029ef30c3a707500c9ce672cadf9897abf5', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: 'edf85bcb5cd434e63ebff9a9c926f8d30c8848f112994e86216741fec6d9ad90', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: 'eaaef3f12c53f5b27b28081972f1a6ffd73317529e1f8840cdd64e005f6a58f5', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: 'caf7737f67638c3051290a642548d92d67092f334690e6273c34d21aaeb5307e', conditions: SHOWCASE_RENEWAL })
});
