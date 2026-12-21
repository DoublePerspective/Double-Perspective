# Browser games

This is the neutral browser-game area for Double Perspective. It is deliberately named `games`, not after a particular collection, so future games can share the same catalogue and storage layout.

## Pilot

`titles/sudoku/` is the first playable browser pilot. It is based on the current Android WebView assets, with Android ads and in-app purchases suppressed for the web build.

Ads remain disabled until the site has an approved web-games ad configuration and consent flow. Do not reuse the Android AdMob application ID in browser code.

## Storage plan

- Keep the small catalogue pages on Cloudflare Pages.
- During the pilot, the Sudoku bundle is also served by Pages for simple testing.
- Before adding all seven full bundles, create a neutral R2 bucket such as `games` and expose it through a cacheable custom hostname such as `play-assets.doubleperspective.com`.
- Put versioned large/shared media under that hostname; keep launch pages and manifests in this directory.
