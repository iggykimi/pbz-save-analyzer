# Third-Party Notices

This project builds on MIT-licensed open-source components and community research for *Phantom Blade Zero*, and uses official game artwork and an open-source font under the terms below. See also [NOTICE](NOTICE).

## Game artwork and trademarks

**Phantom Blade Zero** artwork and screenshots — © PARAWULIN PRODUCTION LIMITED / S-GAME. All rights reserved.

- Source: official Phantom Blade Zero Media Hub, https://pbz.s-game.com/
- Used in `docs/assets/` for the landing hero, section banners (`banner-*.webp`), progress card background (`share-bg.webp`) and link preview image (`og-cover.jpg`).
- Files were only resized and re-encoded as WebP/JPEG for the web; own gradients and text are placed over the artwork in the progress card and link preview.
- This is an unofficial fan-made project, not affiliated with, sponsored, endorsed by or approved by S-GAME. The MIT License does not grant rights to the game's artwork or trademarks.

## Font

**Plus Jakarta Sans** — Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans)

- License: SIL Open Font License, Version 1.1 (`docs/assets/fonts/OFL.txt`)
- Used in `docs/assets/fonts/plus-jakarta-sans-latin.woff2` (self-hosted, Latin subset).

## Open-source components and community research

1. **SaveSmith (`gundamff/SaveSmith`)** — MIT License

1. **SaveSmith (`gundamff/SaveSmith`)** — MIT License
   - Source: https://github.com/gundamff/SaveSmith
   - Used for:
     - `docs/vendor/oozextract/` (WASM Oodle Kraken/Mermaid extractor and `LICENSE`)
     - PBZS v3 container & AES-256-GCM block specification
     - Base catalog schemas (`equipment.json`, `items.json`, `bossDifficulties.json`, `codexEnemies.json`, `codexBooks.json`, `codexMemories.json`, `codexMaps.json`)

2. **pbz-save-rescue (`B1lli/pbz-save-rescue`)** — MIT License
   - Source: https://github.com/B1lli/pbz-save-rescue
   - Used for:
     - Quest metadata reference (`questNames.json`) and Narrative branch semantics (`BranchLocked` / `QC_Failed` missable quest tracking).

3. **pbz-companion (`HiAriesZhou/pbz-companion`)** — MIT License
   - Source: https://github.com/HiAriesZhou/pbz-companion
   - Used for:
     - Official Steam API achievement ID index (`ACH_001`–`ACH_066`, App ID `4115450`), hidden/missable flags, and quest cross-references (`docs/catalogs/achievements.json`).
     - Topographic SVG region contours (`geography.js`) and landmark/collectible pin coordinates (`data/collectibles.json`) adapted with English and Spanish translations into `docs/catalogs/worldMap.json`.
