# Phantom Blade Zero · Save Analyzer

A **100% read-only, spoiler-safe** save file analyzer and 100% completion tracker for *Phantom Blade Zero* (`PBZSaveGame.sav`, PBZS v3 format).

**[Open Live Web App (GitHub Pages)](https://iggykimi.github.io/pbz-save-analyzer/)** — runs completely client-side in your browser. Nothing is uploaded, and your save file is never modified.

---

## Features

- **100% Client-Side & Read-Only:** Decrypts `PBZS v3` containers (`AES-256-GCM`) and decompresses Oodle slots via WebAssembly (`oozextract`) directly in memory. Zero uploads, zero risk of save corruption.
- **Spoiler-Safe by Default (3 Modes):**
  - **Spoiler-Free (Default):** Masks unvisited campaign regions and undiscovered bosses, weapons, accessories, and codex entries behind click-to-reveal cards.
  - **Visited Regions Only:** Shows missing items only inside regions you have already explored.
  - **Show All:** Reveals the full 100% catalog (`?spoilers=all` or sidebar switch).
- **Ordered by Campaign Progression:** Regions, bosses, and codex collectibles follow actual story order (1 → 13) instead of chaotic alphabetical sorting.
- **Missable Quest & Regret Detection:** Flags failed quests (`QC_Failed`) and locked branches (`BranchLocked`), visualizes branch timelines, and collapses prologue tutorials out of your way.
- **Bilingual UI (English & Español):** Zero raw Chinese strings in the UI — all 177 codex entries, 112 items, equipment, regions, and quests are localized cleanly.
- **Local Auto-Sync Server (Optional):** Run `start-analyzer.bat` (or `node server.mjs`) on Windows to auto-detect your Steam `PBZSaveGame.sav` plus `1RealTime`, `2Hourly`, and `3Daily` rolling backups with one-click reload.

---

## Where to Find Your Save File (PC / Steam)

Depending on your Steam library setup, `PBZSaveGame.sav` is usually located at:

```text
<SteamLibrary>\steamapps\common\PBZ\ProjectPBZ\Saved\SaveGames\Steam\<YourSteamID64>\PBZSaveGame.sav
```

*(Backup snapshots are stored right next to it in `1RealTime\`, `2Hourly\`, and `3Daily\`.)*

---

## Usage

### Option A: Browser Only (No Installation)
1. Open the **[GitHub Pages Web App](https://iggykimi.github.io/pbz-save-analyzer/)**.
2. Drag and drop your `PBZSaveGame.sav` onto the page (or click **Choose .sav file**).
3. Switch between save slots (`AutoSave0`, `ManualSave1..N`, etc.) from the sidebar.

### Option B: Local Companion with Auto-Reload (Node.js 20+)
1. Download the latest release ZIP from **[Releases](https://github.com/iggykimi/pbz-save-analyzer/releases)** or clone this repo.
2. Double-click `start-analyzer.bat` (or run `npm start`).
3. If your save is in a non-standard folder, either set `PBZ_SAVE_DIR` or create a `.pbz-local.json` file in the root folder:
   ```json
   {
     "saveDir": "D:\\Path\\To\\ProjectPBZ\\Saved\\SaveGames"
   }
   ```

---

## Resumen en Español

**Phantom Blade Zero Save Analyzer** es una herramienta **100% de solo lectura y libre de spoilers** para analizar tu archivo `PBZSaveGame.sav`:
- Funciona **directamente en el navegador** (GitHub Pages) sin subir tus archivos a ningún servidor, o en local con recarga automática mediante `start-analyzer.bat`.
- **Sin spoilers por defecto:** oculta jefes, armas, accesorios, enemigos y regiones que todavía no has visitado (puedes cambiar entre *Sin Spoilers*, *Visitadas* o *Ver Todo*).
- Muestra tu progreso global, días restantes (66 días), tu Némesis, victoria más rápida, misiones perdibles/fallidas y avance por cada región de la campaña.

---

## Credits & License

- Released under the [MIT License](LICENSE).
- Built using MIT-licensed PBZS format specifications, catalogs, and Oodle WASM extractor from [`gundamff/SaveSmith`](https://github.com/gundamff/SaveSmith) and quest references from [`B1lli/pbz-save-rescue`](https://github.com/B1lli/pbz-save-rescue). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
