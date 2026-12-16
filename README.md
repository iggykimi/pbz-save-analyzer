# Phantom Blade Zero · Save Analyzer

[![Open Live Web Tool](https://img.shields.io/badge/Open_Live_Web_Tool-GitHub_Pages-e03e3e?style=for-the-badge)](https://iggykimi.github.io/pbz-save-analyzer/)
[![Release](https://img.shields.io/github/v/release/iggykimi/pbz-save-analyzer?style=for-the-badge&color=2ec486)](https://github.com/iggykimi/pbz-save-analyzer/releases)

A **100% read-only, spoiler-safe** save file analyzer and 100% completion tracker for *Phantom Blade Zero* (`PBZSaveGame.sav`, PBZS v3 format).

**[Launch Web Tool Now (No Install Needed)](https://iggykimi.github.io/pbz-save-analyzer/)** — runs completely client-side in your browser. Nothing is uploaded, and your save file is never modified. Works offline as an installable PWA!

---

## Features (v2.0)

- **100% Client-Side & Read-Only:** Decrypts `PBZS v3` containers (`AES-256-GCM`) and decompresses Oodle slots via WebAssembly (`oozextract`) directly in memory. Zero uploads, zero risk of save corruption.
- **Spoiler-Safe by Default (3 Modes):**
  - **Spoiler-Free (Default):** Masks unvisited campaign regions and undiscovered bosses, weapons, accessories, and codex entries behind click-to-reveal cards.
  - **Visited Regions Only:** Shows missing items only inside regions you have already explored.
  - **Show All:** Reveals the full 100% catalog (`?spoilers=all` or sidebar switch).
- **Ordered by Campaign Progression:** Regions, bosses, and codex collectibles follow actual story order (1 → 13), plus a **Visited Regions Cleanup Checklist** showing what remains in areas you've already reached.
- **Combat & Exploration Analytics:** Tracks your **66-Day Lifespan seal**, **Your Nemesis**, **Fastest Victory**, **Top Hardest Bosses chart**, **Activated Bells**, and **Unlocked Map Fog Zones**.
- **Detail Drawer & `Ctrl+K` Quick Search:** Click any discovered boss, weapon, or collectible to inspect full stats with direct Fextralife Wiki and MapGenie search links.
- **Shareable Progress Card (PNG):** Export a spoiler-free `1200×630` wuxia summary card directly from your browser.
- **Bilingual UI (English & Español):** Zero raw Chinese strings in the UI — all 177 codex entries, 112 items, equipment, regions, and quests are localized cleanly.
- **Custom AES Key Override:** Configurable in Settings (`⚙`) in case a future game patch rotates the PBZS save key.
- **Local Companion (Optional):** Run `start-analyzer.bat` (Node.js 20+) on Windows to auto-detect your Steam `PBZSaveGame.sav`, scan `1RealTime` / `2Hourly` / `3Daily` backups for **Time Machine** missable quest recovery, and view **Session Progress** diffs.

---

## Where to Find Your Save File (PC / Steam)

```text
<SteamLibrary>\steamapps\common\PBZ\ProjectPBZ\Saved\SaveGames\Steam\<YourSteamID64>\PBZSaveGame.sav
```

---

## Usage

### Option A: Instant Web Tool (Recommended — Zero Setup)
1. Open **[iggykimi.github.io/pbz-save-analyzer](https://iggykimi.github.io/pbz-save-analyzer/)**.
2. Drag and drop `PBZSaveGame.sav` onto the page (or click **Choose .sav file**).
3. Switch save slots (`AutoSave0`, `ManualSave1..N`, etc.) from the top bar.

### Option B: Local Auto-Sync Companion (Node.js 20+)
1. Download the latest release ZIP from **[Releases](https://github.com/iggykimi/pbz-save-analyzer/releases)** or clone this repo.
2. Double-click `start-analyzer.bat` (or run `npm start`).
3. If your save lives in a custom path, create a `.pbz-local.json` file in the root folder:
   ```json
   {
     "saveDir": "D:\\Path\\To\\ProjectPBZ\\Saved\\SaveGames"
   }
   ```

---

## Resumen en Español

**Phantom Blade Zero Save Analyzer** es una herramienta web **100% de solo lectura y libre de spoilers** para analizar tu partida (`PBZSaveGame.sav`):
- Accede directamente desde **[iggykimi.github.io/pbz-save-analyzer](https://iggykimi.github.io/pbz-save-analyzer/)** sin instalar ni clonar nada (también instalable como PWA offline).
- **Sin spoilers por defecto:** oculta jefes, armas, accesorios y regiones que aún no hayas pisado.
- Muestra tu cuenta atrás de **66 días**, **Tu Némesis**, gráfica de jefes más duros, campanas y niebla del mapa, lista de limpieza por zonas exploradas, búsqueda rápida `Ctrl+K` y descarga de **Tarjeta PNG**.
- En modo local (`start-analyzer.bat`), añade **Máquina del Tiempo** para buscar en tus backups en qué archivo seguía viva una misión fallida y comparador de sesión.

---

## Credits & License

- Released under the [MIT License](LICENSE).
- Built using MIT-licensed PBZS format specifications, catalogs, and Oodle WASM extractor from [`gundamff/SaveSmith`](https://github.com/gundamff/SaveSmith) and quest references from [`B1lli/pbz-save-rescue`](https://github.com/B1lli/pbz-save-rescue). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
