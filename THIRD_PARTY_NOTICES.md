# Third-Party Notices

This project builds on MIT-licensed open-source components and community research for *Phantom Blade Zero*:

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
