// The single public approval policy for the portfolio. Nothing renders without
// an entry here: `<product>/<platform>` availability records, `myram/sync-pair`,
// and `<product>/showcase` media groups. Each value binds the exact
// activationDigest(key, content) SHA-256 and the renewal conditions it was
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
// 2026-12-27 (PR #65 re-review, finding 4): the digests were recomputed because
// they now also bind product copy, status wording and template text. The media,
// platform records, claims and inventory commitments they cover are unchanged.
// Recomputing a digest does not authorize that wording: the operator's
// authorization is recorded on PR #65.
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: 'a9b676bb750f43bee0f4d0147a0c8a630ea97455671e962fc871954a67a4b6df', conditions: SHOWCASE_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: '5820695d7323fcf64d7a71d0a0e57f04fadbe4dc43f3bdef4b501dc0611c80fa', conditions: SHOWCASE_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: '07fdb7743943d2ebfd7f96acce16a7bebd1b3d92ee6a2bcf2680574c45cd0eed', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: '6ac961e6b5d11f011b58fe9922ec115092132da2cf55617a6f35821d0e746bc1', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: '04a80d313c194d19cf561e66898162071bd10f66eb63eae0eebe7a0c966f35b1', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: 'fe0ea303a1972900c0792a02225659119852e478f5bab653e00ae866e387c996', conditions: SHOWCASE_RENEWAL })
});
