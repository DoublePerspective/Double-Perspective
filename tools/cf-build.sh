#!/bin/sh
# Cloudflare Pages build: copy the public site into dist/, leaving out
# repo-only files (tools, notes, dotfiles such as .git and .github).
set -e
rm -rf dist
mkdir dist
for f in * .well-known; do
  case "$f" in dist|tools|admin|maps|follow|HANDOFF.md|README.md) continue ;; esac
  [ -e "$f" ] && cp -R "$f" dist/
done
# Cloudflare Pages rejects the whole deployment if any file is over 25 MiB: leave such files out and say so.
find dist -type f -size +25600k -print -exec rm {} \; | sed 's/^/LEFT OUT (over 25 MiB, host it as a GitHub release): /'
echo "Copied $(find dist -type f | wc -l) files to dist/"
