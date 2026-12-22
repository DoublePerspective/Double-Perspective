# Browser games

This is the neutral browser-game area for Double Perspective. It is deliberately named `games`, not after a particular collection, so future games can share the same catalogue and storage layout.

## Pilot

`titles/sudoku/` is the first playable browser pilot. It is based on the current Android WebView assets, with Android ads and in-app purchases suppressed for the web build.

The Sudoku web build contains the AdSense H5 Games tag for publisher `pub-6326517492474050`. It requests a possible interstitial only at the existing between-puzzle transition after every second completed puzzle. Google still decides whether an ad is available and whether it may be shown. H5 ads will not serve until Google approves the AdSense site and grants H5 Games Ads access.

## Storage plan

- Keep the small catalogue pages on Cloudflare Pages.
- During the pilot, the Sudoku bundle is also served by Pages for simple testing.
- Before adding all seven full bundles, create a neutral R2 bucket such as `games` and expose it through a cacheable custom hostname such as `play-assets.doubleperspective.com`.
- Put versioned large/shared media under that hostname; keep launch pages and manifests in this directory.


## Valentine’s Chaos

Added to the English/French catalogue as **Web edition in preparation**. The bilingual marketing page uses current game art and accurately distinguishes internal Android testing from a public release. Browser ad support is planned through the same AdSense H5 setup; it is not live and no revenue is claimed. `valentines-chaos.json` records this status. Browser preparation and commercial acceptance records live in the ValentineVillage source project. Do not change the card to Play until browser layout, save/resume, hints and approved real ad callbacks have been validated.
