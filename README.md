# Obsidian Manager

Obsidian Manager is a personal vault manager for Obsidian. Markdown remains the source of truth; the plugin adds previews and interfaces around existing notes and frontmatter.

## Features

- Organizer
- Workspace Navigation
- Note Link Emoji
- Devs Dashboard
- Cover Preview
- Metadata Filler
- Progress Tracker
- Daily Notes
- Media Library
- Schedule
- PlayStation Sync
- Steam Sync
- Nintendo Switch Import

Full details: [docs/features.md](docs/features.md)

## Installation

Supports desktop and mobile. PSN and Steam synchronization are desktop-only; Nintendo play-history import is local and available wherever Manager runs. Apple Calendar integration is available on macOS with the native helper.

Download or build the plugin, then place it in `.obsidian/plugins/obsidian-manager/` with:

- `manifest.json`
- `main.js`
- `styles.css`
- `config/` when included
- `Manager Calendar.app` for Apple Calendar integration on macOS

## Development

```bash
npm install
npm run build
npm run dev
```

See [docs/development.md](docs/development.md) for source structure and local deployment.
