// Public-safe approval policy. A separate reviewed change is required to add
// an activation. Never commit private evidence, paths, credentials, or raw captures.
// Keys bind product/platform. Values bind the exact activationDigest(key, record) SHA-256
// and review expiry. A content-manifest edit alone cannot activate an action.
export const approvals = Object.freeze({});
