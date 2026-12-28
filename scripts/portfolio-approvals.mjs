// The single public approval policy for the portfolio. `published` is the one
// fixed list of approved files. Every other entry approves one activation:
// `<product>/<platform>` availability records, `myram/sync-pair`, and
// `<product>/showcase` media groups. Each binds its exact digest, which includes
// the whole `published` list, and the renewal conditions it was granted under
// (see portfolio-published.mjs). Approvals have no time expiry: they stay valid
// only while every renewal condition is unchanged, and any change requires a new
// reviewed approval. Editing portfolio-content.json alone cannot activate or
// change anything public. Never commit private evidence, paths, credentials, or
// raw captures.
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
//
// 2026-12-28 (NORD-6): the digests were recomputed because each now binds the
// `published` list instead of the files its own pages load. The published pages,
// media, platform records, claims and inventory commitments are unchanged.
const SHOWCASE_RENEWAL = Object.freeze(['media-content', 'associated-claims', 'build-provenance', 'privacy-classification', 'distribution-eligibility']);
const RECORD_RENEWAL = Object.freeze(['record-content', 'associated-claims', 'build-provenance', 'distribution-eligibility']);
export const approvals = Object.freeze({
  published: Object.freeze({
    'index.html': '168767c6b061f6cbe48fcad14bf7f47b74070eba7bacdf996dd3061dd90c9b8e',
    'timerline/index.html': 'cf5a3b41d3ff35fdcaf5ab1bd68220baea14d588cce661c2e28bd5b69c716807',
    'myram/index.html': '842ce6426c881b7dd6bc0cb44b780bf7fc7ab783535594df6d33a77f52eeda8a',
    'lifeline.html': '2a06d3a50feaea723fe289f5e692920a6765224e5b30e8445d70749f5db8229b',
    'runline/index.html': '4d29d52ed0a0fc2d98d6a733785b7add8a95d6d28fc49496019efa0894012a81',
    'farmline/index.html': '8ce20afc0290d1b0dcf2106c27d58ae56dabb47fe171568c99b28df64ae7cfd4',
    'homepage-dashboard/index.html': '0d3b20b3b8f1852dcc397317160b4cba6c2490643e991ce76e668b00188f4534',
    'icon.png': 'ce99b2d539c0f0fe52ccf9aa6881f4c517c5e89384862eada6d98e7191562d7a',
    'assets/studio-theme.css': '5e13c7498eac2b0742a2504fe303c562701b781a43460ab7268f6d3e4b9e8a2f',
    'portfolio/style.css': '53ff08923adf6a58ab3d9be3b136ce7d41a8d74a5641a19958317459f62db9ac',
    'portfolio/showcase.css': '4d035ab825491dfbe25c5ac02a32f74175ac8a74da8eb2230ed84f97c730cca4',
    'assets/apps/homepage-dashboard.png': '583fbf5164392ca14a4ce2f2785a07827e80bbd9f67ef1c915cae98725dfeefb',
    'assets/apps/lifeline.png': '3db312bdd8468a0c81b0a11fce96b3f7e8c0aa1281a2d5a40ac65f1ff39f550d',
    'assets/apps/myram.png': 'f5e4510c18ba6ef1f485f8146426016555077839ac7efad9054f0c57aaf966da',
    'assets/apps/timerline.png': 'a067b9f61f2e5d3ceba8a456f52ff2078d86e0d79cc937fca3f2e3a3c3130e66'
  }),
  'timerline/showcase': Object.freeze({ sha256: '42b11b2a530bbbcb73be1485349208259542d9e6229332eda9d91734b5937499', conditions: SHOWCASE_RENEWAL }),
  'timerline/ios': Object.freeze({ sha256: 'bcf33989f38d4996dedd101f3c340a695fe1dab0779ad08ef40b5ca4b3dcb9e8', conditions: RECORD_RENEWAL }),
  'myram/showcase': Object.freeze({ sha256: 'c86a96f6254d07bb01c0615305803d1f8b536d7e46d55a9069b69fea2ed690f5', conditions: SHOWCASE_RENEWAL }),
  'myram/ios': Object.freeze({ sha256: '1ac58cdc494f41b0784fde2e89db0f1f6e1956c657c30911dc45c272340d022d', conditions: RECORD_RENEWAL }),
  'myram/macos': Object.freeze({ sha256: '8d7edd41b299971d8aadebb172e0359f9684e5b6f9e944c9ad6e8d5604913f14', conditions: RECORD_RENEWAL }),
  'lifeline/showcase': Object.freeze({ sha256: '58a45941c9022811c912aab91edc5113cb1da1af080bd204a51bd51535b1c1cd', conditions: SHOWCASE_RENEWAL }),
  'runline/showcase': Object.freeze({ sha256: '0f683614835bf098d78beea50ee6efb95811835dde4cada929288910c238fd4a', conditions: SHOWCASE_RENEWAL }),
  'farmline/showcase': Object.freeze({ sha256: '13ba709bf04c495537c3d1df4226a6bac93cbbdda177de7c17fe63c2cd1cd214', conditions: SHOWCASE_RENEWAL }),
  'homepage-dashboard/showcase': Object.freeze({ sha256: '15a40d1c73a6e1d5f339273428bab31230c3311f0d966f8e32313ce8657825f3', conditions: SHOWCASE_RENEWAL })
});
