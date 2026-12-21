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

