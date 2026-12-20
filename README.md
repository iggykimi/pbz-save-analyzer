![Phantom Blade Zero Save Analyzer](docs/assets/og-cover.jpg)

# Phantom Blade Zero Save Analyzer & Steam Achievement Tracker

[![Open web tool](https://img.shields.io/badge/Open_web_tool-GitHub_Pages-e03e3e?style=for-the-badge)](https://iggykimi.github.io/pbz-save-analyzer/)
[![Release](https://img.shields.io/github/v/release/iggykimi/pbz-save-analyzer?style=for-the-badge&color=2ec486)](https://github.com/iggykimi/pbz-save-analyzer/releases)

Check which bosses, quests and collectibles you’re missing in Phantom Blade Zero on PC. Open `PBZSaveGame.sav` in the free browser tool to see your progress toward Steam achievements. Your save stays on your device and the analyzer never changes it.

[English](https://iggykimi.github.io/pbz-save-analyzer/?lang=en) · [Español](https://iggykimi.github.io/pbz-save-analyzer/es.html) · [Releases](https://github.com/iggykimi/pbz-save-analyzer/releases) · [Support on Ko-fi](https://ko-fi.com/iggykimi)

## What it shows

- Bosses in campaign order: attempts, wins, failed attempts and best recorded win times. Failed attempts include any attempts without a win. The save does not tell us which ended in death.
- Equipped main weapons (with the active blade), Shaqi weapons, accessories and medicines, each with its stats.
- Missable quests, with the save slot or backup where each was still active.
- Codex entries (enemies, books, Memory Flowers) by region, with spoiler modes.
- Progress on all 66 Steam achievements, including any a failed quest has already blocked.
- Slot and backup comparison: completion, bosses, gear, play time and deaths.
- JSON export and a spoiler-free share card (1200×630 PNG).
- English and Spanish UI, `Ctrl+K` search, offline PWA.

## Where to find your save file (PC / Steam)

```text
<SteamLibrary>\steamapps\common\PBZ\ProjectPBZ\Saved\SaveGames\Steam\<YourSteamID64>\PBZSaveGame.sav
```

In Steam, right-click the game and choose **Properties → Installed Files → Browse**. From there, open `ProjectPBZ\Saved\SaveGames\Steam` and select the folder with your Steam ID.

## Usage

### Web tool

1. Open [iggykimi.github.io/pbz-save-analyzer](https://iggykimi.github.io/pbz-save-analyzer/).
2. Drop `PBZSaveGame.sav` anywhere on the page or click **Open save file**. To explore without a file, choose **Try the demo**.
3. Switch slots or backups from the top bar.

### Local companion (Node.js 20+)

1. Download the latest release ZIP or clone the repo.
2. Double-click `start-analyzer.bat` (or run `npm start`).
3. For a custom save path, create `.pbz-local.json` in the repo root:

   ```json
   {
     "saveDir": "D:\\Path\\To\\ProjectPBZ\\Saved\\SaveGames"
   }
   ```

The progress estimate averages eight categories equally. It includes quests recorded in the save, so discovering a new quest can lower the estimate even as you advance through the story.

## Updating the website

Edit `build/page.html` and `docs/lib/i18n.js`, then run `npm run build` to refresh both language pages and the [sitemap](https://iggykimi.github.io/pbz-save-analyzer/sitemap.xml).

## Technical notes

- Decrypts PBZS v3 containers (AES-256-GCM) and decompresses Oodle slots with WebAssembly (`oozextract`) in memory.
- Static page hosted on GitHub Pages; works offline as an installable PWA. The local companion adds auto-sync and local backup scanning.
- Official artwork from the Phantom Blade Zero Media Hub, served as responsive WebP. Font: self-hosted Plus Jakarta Sans.
- Specs, catalogs and Oodle extractor from [`gundamff/SaveSmith`](https://github.com/gundamff/SaveSmith); quest references from [`B1lli/pbz-save-rescue`](https://github.com/B1lli/pbz-save-rescue); achievement API ID mappings from [`HiAriesZhou/pbz-companion`](https://github.com/HiAriesZhou/pbz-companion). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Credits & License

- Source code released under the [MIT License](LICENSE).
- Official artwork: © PARAWULIN PRODUCTION LIMITED / S-GAME, taken from the official Phantom Blade Zero Media Hub and resized for the web. Unofficial fan-made tool, not affiliated with or endorsed by S-GAME. See [NOTICE](NOTICE).
- Font: [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) under the SIL Open Font License 1.1.
