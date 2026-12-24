// The single public approval policy for the portfolio. Nothing renders without
// an entry here: `<product>/<platform>` availability records, `myram/sync-pair`,
// and `<product>/showcase` media groups. Each value binds the exact
// activationDigest(key, content) SHA-256 and a review expiry; editing
// portfolio-content.json alone cannot activate or change anything public.
// Never commit private evidence, paths, credentials, or raw captures.
//
// The showcase entries carry forward the operator-reviewed media catalog that
// PR #65 bound by catalog SHA-256 5aa1d0b2…1528, re-bound after the catalog
// moved into portfolio-content.json and five PNG fallbacks had EXIF/ICC
// metadata removed (pixel data unchanged). No availability record is approved.
const SHOWCASE_REVIEW_EXPIRES = '2027-03-31T00:00:00Z';
export const approvals = Object.freeze({
  'timerline/showcase': Object.freeze({ sha256: 'f838b604cb2712a6023ff1b5cbd7a3ec4869e02dd967ce92c1735b2352c5f5a6', expiresAt: SHOWCASE_REVIEW_EXPIRES }),
  'myram/showcase': Object.freeze({ sha256: '07a493503f61ab50868f3fa01ed6c11d6e95a52b2b2f1e5110e4f08d1b490059', expiresAt: SHOWCASE_REVIEW_EXPIRES }),
  'lifeline/showcase': Object.freeze({ sha256: 'e60731771b789aa627a63ebef54e734a1cfdf30c17f0c2426dcdbfe9de0a2757', expiresAt: SHOWCASE_REVIEW_EXPIRES }),
  'runline/showcase': Object.freeze({ sha256: '43806ac7c9afcee9e54c01f8f5cf1274b754dbc678903ee4d41725f2ac1183c7', expiresAt: SHOWCASE_REVIEW_EXPIRES }),
  'farmline/showcase': Object.freeze({ sha256: '752e3bdd2b562b81c8a013fc0121ef71e3e359af12e5b83315012cfb3e4ccdf5', expiresAt: SHOWCASE_REVIEW_EXPIRES }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: '7a71037d85548f300fe72155c9d74fdc9bcf5313565127b0f0c23067920e8fb7', expiresAt: SHOWCASE_REVIEW_EXPIRES })
});
