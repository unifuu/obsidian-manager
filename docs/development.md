# Development

## Source structure

Feature code lives in dedicated folders under `src/`. The entry point `src/main.ts` coordinates plugin lifecycle, settings, and registration.

| Module | Responsibility |
| --- | --- |
| `cover-preview/` | Internal-link cover hover previews |
| `daily-notes/` | Daily dashboard, journal feed, history, activity and task formatting |
| `timeline/` | Markdown timeline storage, Log, and Apple Calendar integration |
| `media-library/` | Media browsing, filtering, showcase, and game-platform synchronization |
| `metadata/` | Media metadata providers, matching, origins, and title normalization |
| `progress/` | Chapter and episode checklist progress |
| `organizer/` | File and note organization, property history cleanup |
| `text-normalization/` | Text conversion rules |
| `shared/` | Common note-link parsing and resolution |

The former `game-library/` source folder is now `media-library/`. Existing command IDs, workspace view IDs, and saved settings remain compatible.


Install dependencies:

```bash
npm install
```

Run the production build:

```bash
npm run build
```

Start the development bundle:

```bash
npm run dev
```

For local deployment, create a Git-ignored `.vault-path` file:

```bash
printf '%s\n' '/path/to/My Vault' > .vault-path
./deploy.sh
```

Or provide a vault for one command:

```bash
OBSIDIAN_VAULT="/path/to/My Vault" ./deploy.sh
```

The deployment script builds the plugin and copies `manifest.json`, `main.js`, `config/`, and `styles.css` into the vault plugin folder. On macOS, the production build also compiles the Calendar helper with Xcode Command Line Tools, and deployment copies `Manager Calendar.app` alongside the plugin. The script preserves vault-specific `data.json` settings.

Reload Obsidian or toggle Obsidian Manager off and on after deployment.
