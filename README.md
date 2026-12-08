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

**Organizer note rules** process root-level Markdown notes in three categories: Properties (first matching configured frontmatter reference wins), Questions (unmatched filenames ending in `?` or `？`), and Nouns (remaining notes). All destination folders are editable. Questions default to `🍵 Mindset/Questions` and use the Question template, with the existing Topic template as a fallback. Nouns default to `🍵 Mindset/Nouns`. Empty Question or Noun destinations skip that category. Existing notes inside folders are not moved.

### Daily notes

The dashboard has five tabs: Today, Stream, Review, Clips, and Overview. Stream groups entries beginning with a 24-hour timestamp by date, newest first. Review displays previous note bodies without YAML properties. Clips collects HTTP(S) links, #clip-tagged lines, and content under Clips, Links, or Interesting Information headings. Overview shows per-day task and tracker completion, timestamped entry and clip counts, and logged activity time for configured activity properties. Historical tabs are read-only and load in batches of ten notes, with clickable dates to open the source.

Use the calendar-check ribbon icon or **Open Today dashboard** to open a focused view of today’s daily note (named `YYYY-MM-DD` and marked with `type: [[🗓️]]`). Use the week strip to browse dates, with a Today button to return to the current day. The summary shows task counts. Quick capture on the current day adds tasks to Tasks and timestamped thoughts to Confessions. Tasks, Trackers, and Confessions display their existing Markdown sections, including nested headings. Use Edit section to update the original Markdown or Open note to edit in Obsidian. Properties and unrelated sections are preserved.

Use the calendar ribbon icon or the **Open journals** command to browse daily notes in a continuous, newest-first feed. Notes marked with `type: [[🗓️]]` show only their rendered Markdown body, without properties. Older notes load as you scroll; click a date to open its source note or use the refresh button to reload the feed.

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

### Media Library panel

Click the library ribbon icon or run **Media Library: Open panel** to open a dedicated workspace tab. The existing **Game Library: Open panel** command opens the Games category. Switch between All, Game, Books, Anime, and Movies without leaving the panel. All opens by default and shows combined totals, completion statistics, category breakdowns, and searchable media cards. Each category initially filters to in-progress items. In-progress items in the All tab default to media type order (Games, Books, Anime, Movies), then alphabetically within each type. Completed items are grouped by finish month, newest first, with missing finish months shown last. Cards show origin flags alongside the media type.

In the Game category, switch between **Grid** and **Showcase**. Showcase opens with completed games ordered by finish date, newest first, and displays covers in a centered, perspective-style carousel. Browse by swiping, dragging, horizontal scrolling, arrow keys, navigation buttons, or the position slider. Showcase advances every five seconds and loops after the last cover. Use Pause or Play to control it. Reduced-motion preferences start playback paused. Click a cover to open its note or right-click (long-press on mobile) to update progress.

Each category reads its configured vault-relative notes folder (including subfolders) and recognizes its existing note type. The default movie, anime, and book folders also support conventional emoji-prefixed folder names. Set these paths in **Media Library** settings if needed. No additional database or migration is required, and existing Obsidian Bases continue to work.

| Category | Note type | Card details and actions |
| --- | --- | --- |
| Games | `[[🎮]]` | Platforms, playtime, last played, chapter progress, PSN sync |
| Movies | `[[🎬]]` | Directors, origin, rating, watched status |
| Anime | `[[📺]]` | Studios, origin, episode progress |
| Books | `[[📚]]` | Authors, origin, chapter progress |

- Browse cover cards, search titles and aliases as well as creators, filter by status and platform or origin, and sort by category-specific fields.
- View completion rates and category-specific statistics: game playtime, platform/origin breakdowns, and ratings.
- Click a card to open the original note in a separate tab. Right-click (or long-press on mobile) for **Update progress** for games, anime, and books, or **Mark watched** for movies. Keyboard users can open the context menu with Shift+F10.
- Use **Sync PSN** in Games on supported desktop versions. The panel refreshes after note changes.

The panel follows the existing checkbox convention: `status: false` means Playing, Watching, or Reading, and `status: true` means Completed. Unset status is displayed as On hold if there is evidence of progress, or Not started otherwise. Clicking **Mark watched** updates only a movie's status and fills a missing finished date. The library is available on desktop and mobile; PSN synchronization remains desktop-only.

### Game Library Sync (PlayStation)

Synchronize played titles from your own PSN account with existing Markdown game notes. The MVP does not import new notes, synchronize unplayed purchases, retrieve trophies, or create a separate library dashboard.

**Setup (Obsidian desktop 1.11.4 or later):**

1. Open Obsidian Manager settings and find **Media Library**. Specify the vault-relative game notes folder (default: `Games`). Only notes in this folder and its subfolders are eligible.
2. Sign in to [PlayStation](https://www.playstation.com/) using your browser. In that same browser, open [Sony's NPSSO endpoint](https://ca.account.sony.com/api/v1/ssocookie) and copy only the 64-character `npsso` value. Treat this token like a password.
3. Create or select a local Obsidian secret for **NPSSO token**. Do not put the token in notes, plugin `data.json`, or Git.
4. Create or select a second local secret for **PSN OAuth client authorization**. Use the community-documented mobile OAuth client's complete `Basic` authorization header value or its client secret (see the [PSN PHP client reference](https://github.com/Tustin/psn-php/blob/master/src/Client.php), in the OAuth token exchange). The shared client credential is not bundled in this repository. This is not your PlayStation password.
5. Run **Game Library: Sync PlayStation games** from the Command Palette. Review the proposed field changes, deselect any unwanted rows, then apply the selected updates.

The command retrieves paginated played-game history and matches `type: [[🎮]]` or `type: game` notes first by `psn_id`, then by exact normalized title or alias. Notes explicitly associated only with non-PlayStation platforms are excluded from title matching. Ambiguous matches and conflicting edition IDs are skipped. To link an unmatched title manually, set the correct note's `psn_id` to the identifier shown in the preview and run the command again.

| Property | Type | Meaning |
| --- | --- | --- |
| `psn_id` | Text | PSN title/edition identifier |
| `playtime` | Number | Cumulative hours, rounded to two decimal places |
| `last_played` | Date | Local calendar date of the most recent play session |
| `synced` | Date | Date the selected note's synchronization was applied |

Missing remote values never clear existing fields. Other properties, including chapter progress, status, ratings, and dates, and the note body remain unchanged. Repeated synchronization updates the existing notes rather than creating duplicates. The synchronized properties can be used in Bases and on mobile without connecting PSN there.

**Privacy and compatibility:** The integration uses unofficial, community-documented PlayStation endpoints, which may change at any time. Tokens are sent only to Sony/PlayStation HTTPS endpoints; redirects are not followed. The plugin stores secret references only, using Obsidian's device-local SecretStorage API for credential values (its at-rest encryption depends on Obsidian). Access tokens stay in memory for the current sync. Remove the local secrets from Obsidian's secret settings to disconnect, or renew an expired NPSSO token there. No background synchronization or telemetry is introduced. On older Obsidian versions and mobile, the existing Manager features remain available; the PSN sync command is disabled. The provider implementation follows the [community PSN API documentation](https://psn-api.achievements.app/api-docs/users) and the feature design is inspired by [Gameeer](https://github.com/houjoe0829/obsidian-gameeer).

## Settings

Open **Settings → Community plugins → Obsidian Manager** to configure:

- The cover frontmatter property; image organization is limited to the vault root.
- Cover-image mappings, property rules, and Question and Noun destination folders.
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
