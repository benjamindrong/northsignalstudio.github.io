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
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: '9c4c0ff8ddc3fa5d1afec56f11b896ec889af03d3c80900f5714d1b41f548453', conditions: SHOWCASE_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: '8a3f367399e6f97fc258497bb2a3b41e5737b6ef5589e737b37f0238f306baf4', conditions: SHOWCASE_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: '2db44f4ca111c204ed9e11e1da751991e52de3075bfc4ba06cdbace024a08e13', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: '9b6976a8fd4593df72eb517deae9d4d1e07bf511ccdff7c2d86f9cf727b9b978', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: 'a023a593c6200e97954616d3bc10736da9364dcec5ce053a0301f31cbe584094', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: '57c8bba0e25a37b36fb32f366d0b5ba2e2a83f01647ad054dd3a537b9a4ef97c', conditions: SHOWCASE_RENEWAL })
});
