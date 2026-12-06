# Obsidian Manager

Obsidian Manager is a personal vault manager for Obsidian. It helps organize notes and cover images, maintain daily logs, enrich game, anime, book, and movie notes, and track progress without replacing the Markdown notes that remain your source of truth.

## At a glance

- Preview a note's cover image when hovering an internal link.
- Organize local cover images and related root-level notes with configurable rules.
- Fill missing metadata for games, anime, books, and movies from public services.
- Track game and book progress from checklists or totals.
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

**Cover-image rules** map a note folder to a target image folder. Local cover and embedded images are moved only when the image file is stored directly in the vault root; images already inside folders are skipped. Supported formats are PNG, JPG, JPEG, GIF, WebP, BMP, and SVG. Remote and `data:` covers are never moved. Target folders are created as needed, and duplicate filenames receive a numeric suffix rather than overwriting a file.

**Related root-note rules** move root-level Markdown notes when another note references them through a selected frontmatter property. New installations load editable defaults from [`config/organizer-rules.json`](config/organizer-rules.json) for `studio`, `series`, `origin`, and `author`. Root-level Markdown notes whose filenames end in `?` are moved to `🍵 Mindset/Topics` and seeded from `☁️ Infras/Templates/💬 Topic`; other remaining root notes are moved to `🍵 Mindset/Nouns`.

### Daily notes

On a note with `type: [[🗓️]]`, run **Open manager panel** or use the pie-chart ribbon icon. The window lets you select:

- A plain Markdown task for the next chapter or episode of any in-progress game, book, or anime note, or a Watch task for an in-progress movie note. Movies appear after anime entries, and tasks are appended at the end of `## 📋 Tasks`.

Obsidian Manager also automatically wraps completed daily-note checklist items in `~~strikethrough~~`, and removes that formatting when an item is unchecked.

### Metadata filling

Run **Fill metadata based on note type** with an active note that has a `title` frontmatter value. Only empty fields are filled; existing values are preserved.

| Note type | Sources | Fields that may be filled |
| --- | --- | --- |
| `type: [[🎮]]` | IGDB | `studio`, `origin`, `platform`, `series`, `released`, `cover`, `aliases` |
| `type: [[📺]]` | AniList, with Bangumi cover and Traditional Chinese title support | `studio`, `origin`, `episodes`, `released`, `cover`, `aliases` |
| `type: [[📚]]` | Google Books, with Open Library fallback; Wikidata for origin and Traditional Chinese aliases | `author`, `origin`, `released`, `isbn` (ISBN-13), `cover`, `aliases` |
| `type: [[🎬]]` | TMDB | `origin`, `director`, `series`, `released`, `cover`, `aliases` |

Game lookups require an IGDB Client ID and Client Secret. Movie lookups require a TMDB v3 API key. AniList and book lookups need no credentials. Movie aliases prefer TMDB's Hong Kong, Taiwan, or Singapore Traditional Chinese translation, falling back to a Traditional-Chinese conversion of the mainland China translation. Book lookup supports fiction, literature, nonfiction, and technical books. Use a title in the form `Title - Author` to make any book search more specific. You can choose whether to confirm among multiple matches and whether aliases should use Traditional Chinese.

When a game or movie belongs to a series, Manager fills `series` only if its name matches an existing note in `☁️ Infras/Options/Series`. It writes a wikilink to that note, preserving its name and emoji prefix; unmatched series are left blank.

### Progress tracking

Run **Update progress for active game, anime, or book note** or use the **Open manager panel** ribbon icon. The progress window shows the title and cover, a percentage bar, direct numeric input, and quick increment/decrement controls.

- **Games** use numbered checkboxes under `## Chapters`.
- **Books** use `chapters` and `progress`, with either a numbered `## Chapters` checklist or a manual chapter total. Use the refresh button in the progress window to fetch numbered chapters from Open Library using the note's ISBN, with an exact-title fallback.
- **Anime** uses `episodes` and `progress`, with either a numbered `## Episodes` checklist or a manual episode total. Refresh episode titles from the tracker when needed.

Finishing every chapter or episode sets `status` to a checked checkbox and sets `finished` to the current date.

## Settings

Open **Settings → Community plugins → Obsidian Manager** to configure:

- The cover frontmatter property; image organization is limited to the vault root.
- Cover-image mappings, related root-note rules, and the topic-note target folder.
- IGDB and TMDB credentials, match-selection behavior, and Traditional Chinese aliases.

Plugin settings, including IGDB and TMDB credentials and a temporary OAuth token, are stored only in the vault-local `data.json`. Do not commit that file.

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

The script builds the plugin and copies `manifest.json`, `main.js`, `config/`, and `styles.css` into the vault's plugin folder. Reload Obsidian or toggle Obsidian Manager off and on after deployment. It does not copy `data.json`, so vault-specific settings are retained.
