![Phantom Blade Zero Save Analyzer](docs/assets/og-cover.jpg)

# Phantom Blade Zero Save Analyzer

[![Open Live Web Tool](https://img.shields.io/badge/Open_Live_Web_Tool-GitHub_Pages-e03e3e?style=for-the-badge)](https://iggykimi.github.io/pbz-save-analyzer/)
[![Release](https://img.shields.io/github/v/release/iggykimi/pbz-save-analyzer?style=for-the-badge&color=2ec486)](https://github.com/iggykimi/pbz-save-analyzer/releases)
[![Star on GitHub](https://img.shields.io/github/stars/iggykimi/pbz-save-analyzer?style=for-the-badge&label=Star%20on%20GitHub&color=e5a94c)](https://github.com/iggykimi/pbz-save-analyzer)
[![Support on Ko-fi](https://img.shields.io/badge/Support_on_Ko--fi-iggykimi-ff5e5b?style=for-the-badge&logo=ko-fi&logoColor=white)](https://ko-fi.com/iggykimi)

A **100% read-only, spoiler-safe** save file analyzer and 100% completion tracker for *Phantom Blade Zero* (`PBZSaveGame.sav`, PBZS v3 format).

**[Launch Web Tool Now (No Install Needed)](https://iggykimi.github.io/pbz-save-analyzer/)** — runs completely client-side in your browser. Nothing is uploaded, and your save file is never modified. Works offline as an installable PWA!

---

## Features

- **100% Client-Side & Read-Only:** Decrypts `PBZS v3` containers (`AES-256-GCM`) and decompresses Oodle slots via WebAssembly (`oozextract`) directly in memory. Zero uploads, zero risk of save corruption.
- **Equipped Loadout Showcase:** Inspect your active Main Weapons (and currently drawn blade), Shaqi Weapons, Accessory Talismans, and equipped Top/Bottom Medicines right on the Overview — each clickable for full specs.
- **In-Container & Backup Time Machine:** Scans every slot inside your loaded `PBZSaveGame.sav` (`AutoSave0`, `ManualSave1..N`, `ChapterStartSave`, etc.) — **both client-side on GitHub Pages and across local backups** — to pinpoint the exact save slot or backup where a failed/locked quest was still alive, with **1-click slot switching**.
- **Interactive Slot & Backup Comparator:** Diff any two slots (`ManualSave2` → `AutoSave0`) or backups to see completion delta, newly defeated bosses, unlocked weapons/Phantom Edges/accessories, play time delta, and deaths delta.
- **Spoiler-Safe by Default (3 Modes):**
  - **Spoiler-Free (Default):** Masks unvisited campaign regions and undiscovered bosses, weapons, accessories, and codex entries behind click-to-reveal cards.
  - **Visited Regions Only:** Shows missing items only inside regions you have already explored.
  - **Show All:** Reveals the full 100% catalog (`?spoilers=all` or sidebar switch).
- **Ordered by Campaign Progression & Cleanup Checklist:** Regions, bosses, and codex collectibles follow actual story order (1 → 13), with per-region **Activated Bells** counts, a **3-column Bestiary Compendium**, and an interactive **Visited Regions Cleanup Checklist** (click any item to open its Detail Drawer).
- **Boss Mastery & Armory Upgrades:** Tracks **1st Try** flawless victories, average deaths per boss, *Most Deaths / Longest Fights* chart breakdown, Equipped Now Armory spotlight, upgrade pips, and medicine capacity pips.
- **Official Artwork & Fast Loading:** Dark lacquer palette with official *Phantom Blade Zero* screenshots from the S-GAME Media Hub in the landing hero and every tab (served as responsive, lazy-loaded WebP), self-hosted Plus Jakarta Sans font, and a lightweight installable PWA that works offline.
- **Hierarchical Codex (Books & Flowers):** Inspect collected Flower Petals and multi-page Document Chapters inside parent cards and detail drawers.
- **66 Official Steam Achievements Tracker:** Full bilingual mapping of `ACH_001`–`ACH_066` (hidden spoiler protection, progress bars with resolved human-readable accessory & flower names, and automatic warnings when an achievement is blocked by a failed quest in the current slot).
- **Visual Share Card Preview & PNG Export:** Preview and download a spoiler-free `1200×630` wuxia summary card directly from your browser.
- **English-Default Bilingual UI (English & Español) & `Ctrl+K` Search:** Zero raw Chinese strings in the UI — keyboard-navigable `Ctrl+K` command palette, clean domain SVG iconography, and custom AES key override in Settings (`⚙`).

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
3. Switch save slots (`AutoSave0`, `ManualSave1..N`, etc.) from the top bar or Time Machine.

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
- **Equipamiento actual:** Armas principales (con arma activa destacada), armas Shaqi, amuletos y medicinas equipadas.
- **Máquina del Tiempo en navegador y local:** Detecta en qué slot del mismo `.sav` (o backup local) seguía viva una misión fallida, con cambio de slot en un clic.
- **Comparador de slots y backups:** Compara cualquier par de slots para ver jefes derrotados, armas, tiempo y muertes entre dos puntos de tu partida.
- **Sin spoilers por defecto:** Oculta jefes, armas, accesorios y regiones que aún no hayas pisado, con **Códice jerárquico** (pétalos y capítulos), medallas **1.er intento**, campanas por región, búsqueda rápida `Ctrl+K` con teclado y **Vista previa + descarga de Tarjeta PNG**.

---

## Credits & License

- Source code released under the [MIT License](LICENSE).
- Official artwork: © PARAWULIN PRODUCTION LIMITED / S-GAME, taken from the official Phantom Blade Zero Media Hub and resized for the web. Unofficial fan-made tool, not affiliated with or endorsed by S-GAME. See [NOTICE](NOTICE).
- Font: [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) under the SIL Open Font License 1.1.
- Built using MIT-licensed PBZS format specifications, catalogs, and Oodle WASM extractor from [`gundamff/SaveSmith`](https://github.com/gundamff/SaveSmith), quest references from [`B1lli/pbz-save-rescue`](https://github.com/B1lli/pbz-save-rescue), and achievement API ID mappings from [`HiAriesZhou/pbz-companion`](https://github.com/HiAriesZhou/pbz-companion). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
