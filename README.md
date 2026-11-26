# Obsidian Manager

Obsidian Manager is a personal vault manager for Obsidian. It helps organize notes and cover images, maintain daily logs, enrich game, anime, and book notes, and track progress without replacing the Markdown notes that remain your source of truth.

## At a glance

- Preview a note's cover image when hovering an internal link.
- Organize local cover images and related root-level notes with configurable rules.
- Log daily activities, get-up time, and expenses; render an activity chart in a note.
- Fill missing metadata for games, anime, and books from public services.
- Track game, anime, and book progress from checklists or totals.
- Automatically strike through completed tasks in daily notes.

## Features

### Cover previews

Hover an internal link in Reading view or Live Preview to see the linked note's cover without opening it. Set the cover in the configured frontmatter property (by default, `cover`). Obsidian Manager accepts:

- A vault-relative image path, such as `assets/arknights-cover.jpg`.
- A wikilink, such as `[[assets/arknights-cover.jpg]]`.
- A remote `http` or `https` image URL.
- A `data:` image URL.

```yaml
---
cover: https://images.igdb.com/igdb/image/upload/t_cover_big_2x/cocv1v.webp
---
```

The preview does not intercept pointer input and closes when you click or navigate.

### Vault organization

Run **Organize vault files** from the Command Palette or use the folder ribbon icon.

**Cover-image rules** map a note folder to a target image folder. A cover is moved only when it is a local image inside the configured image-source folder; leave that source folder blank to use the vault root. Supported formats are PNG, JPG, JPEG, GIF, WebP, BMP, and SVG. Remote and `data:` covers are never moved. Target folders are created as needed, and duplicate filenames receive a numeric suffix rather than overwriting a file.

**Related root-note rules** move root-level Markdown notes when another note references them through a selected frontmatter property. New installations load editable defaults from [`organizer-rules.json`](organizer-rules.json) for `studio`, `series`, and `origin`. Root-level Markdown notes whose filenames end in `?` can also be routed to a dedicated question-note folder.

### Daily notes

On a note with `type: [[🗓️]]`, run **Log activity time for active daily note** or use the pie-chart ribbon icon. The log window records:

- Minutes for each configured activity, with configurable quick-adjustment buttons.
- `🛏️` as a get-up time.
- `🛒` as a numeric daily expense total, including an optional amount-to-add control.

Add this code block to a daily note to show its activity chart in Reading view:

````markdown
```activity-tracker
```
````

The chart shows each activity's logged minutes and share of the total. When the current and prior daily-note filenames use `YYYY-MM-DD`, it also compares each activity with the previous daily note in the same folder.

Obsidian Manager also automatically wraps completed daily-note checklist items in `~~strikethrough~~`, and removes that formatting when an item is unchecked.

### Metadata filling

Run **Fill metadata based on note type** with an active note that has a `title` frontmatter value. Only empty fields are filled; existing values are preserved.

| Note type | Sources | Fields that may be filled |
| --- | --- | --- |
| `type: [[🎮]]` | IGDB | `studio`, `origin`, `platform`, `series`, `released`, `cover`, `aliases` |
| `type: [[📺]]` | AniList, with Bangumi cover and Traditional Chinese title support | `studio`, `origin`, `episodes`, `released`, `cover`, `aliases` |
| `type: [[📚]]` | Google Books, with Open Library fallback; Wikidata for author origin when available | `author`, `origin`, `released`, `cover` |

Game lookups require an IGDB Client ID and Client Secret. AniList and book lookups need no credentials. Book lookup supports fiction, literature, nonfiction, and technical books. Use a title in the form `Title - Author` to make any book search more specific. You can choose whether to confirm among multiple matches and whether aliases should use Traditional Chinese.

### Progress tracking

Run **Update progress for active game, anime, or book note** or use the checklist ribbon icon. The progress window shows the title and cover, a percentage bar, direct numeric input, and quick increment/decrement controls.

- **Games** use numbered checkboxes under `## Chapters`.
- **Anime** use the `episodes` frontmatter property and `progress`. A numbered `## Episodes` checklist is supported; the refresh button fetches English episode titles from Jikan and falls back to MyAnimeList.
- **Books** use `chapters` and `progress`, with either a numbered `## Chapters` checklist or a manual chapter total.

Finishing every chapter or episode sets `status` to `[[🟣 Fin]]` and `finished` to the current date.

## Settings

Open **Settings → Community plugins → Obsidian Manager** to configure:

- The cover frontmatter property and the permitted local image-source folder.
- Cover-image mappings, related root-note rules, and the question-note target folder.
- Daily activities, their frontmatter properties, chart colors, and the quick-adjustment size.
- IGDB credentials, match-selection behavior, and Traditional Chinese aliases.

Plugin settings, including IGDB credentials and a temporary OAuth token, are stored only in the vault-local `data.json`. Do not commit that file.

## Install and develop locally

Install dependencies:

```bash
npm install
```

Build the production bundle:

```bash
npm run build
```

For local deployment, place the vault's absolute path in the Git-ignored `.vault-path` file, then run the deployment script:

```bash
printf '%s\n' '/path/to/My Vault' > .vault-path
./deploy.sh
```

Or deploy to a vault for one command only:

```bash
OBSIDIAN_VAULT="/path/to/My Vault" ./deploy.sh
```

The script builds the plugin and copies `manifest.json`, `main.js`, `organizer-rules.json`, and `styles.css` into the vault's plugin folder. Reload Obsidian or toggle Obsidian Manager off and on after deployment. It does not copy `data.json`, so vault-specific settings are retained.
