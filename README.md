# Obsidian Manager

Obsidian Manager is a personal vault manager for Obsidian.

Markdown remains the source of truth. The plugin adds previews and interfaces around existing notes and frontmatter; it does not replace them with a separate database.

## Modules

### Organizer

Move and clean up vault content without editing note bodies.

- **Image Organizer** - Moves root-level cover and embedded images into configured folders based on note-folder rules.
- **Note Organizer** - Moves root-level notes by frontmatter property, question filename, or noun category.
- **Property History Cleaner** - Removes unused historical property values from the configured property vocabulary.
- **Text Normalization** - Converts full-width characters in the selected text or active Markdown note.

Run **Organize vault files** from the Command Palette or use the folder ribbon icon.

#### Organizer rules

- Cover property: `cover` by default.
- Image formats: PNG, JPG, JPEG, GIF, WebP, BMP, and SVG.
- Remote and `data:` cover URLs are not moved.
- Existing files in folders are left untouched.
- Duplicate filenames receive a numeric suffix.

Root-level Markdown notes are processed in this order:

1. **Properties** - The first matching configured frontmatter reference determines the destination.
2. **Questions** - Unmatched filenames ending in `?` or `？` move to the configured Question folder.
3. **Nouns** - Remaining notes move to the configured Noun folder.


### Cover Preview

Hover an internal link in Reading view or Live Preview to preview the linked note's cover.

Supported cover values are:

- A vault-relative image path.
- A wikilink such as `[[assets/cover.jpg]]`.
- A remote `http` or `https` URL.
- A `data:` image URL.

```yaml
---
cover: https://example.com/cover.jpg
---
```

The preview opens after a short delay, does not intercept pointer input, and closes when the link or preview is clicked or navigation occurs.

### Metadata Filler

Fill missing metadata for media notes while preserving existing frontmatter values.

Run **Fill metadata based on note type** from the Command Palette while a Markdown note is active.

| Note type | Catalog source | Fields |
| --- | --- | --- |
| `type: [[🎮]]` | IGDB | `studio`, `origin`, `platform`, `series`, `released`, `cover`, `aliases` |
| `type: [[📺]]` | AniList | `studio`, `origin`, `episodes`, `released`, `cover`, `aliases` |
| `type: [[📚]]` | Google Books, Open Library, Wikidata | `author`, `origin`, `released`, `isbn`, `cover`, `aliases` |
| `type: [[🎬]]` | TMDB | `origin`, `director`, `series`, `released`, `cover`, `aliases` |

- Existing fields are preserved.
- Book searches support `Title - Author` for more specific results.
- Anime aliases can use Traditional Chinese; Bangumi supplies an additional cover fallback.
- Movie aliases prefer Hong Kong, Taiwan, or Singapore Traditional Chinese translations.
- Series names are linked only when a matching series note exists in `☁️ Infras/Options/Series`.
- A match-selection mode can be enabled for ambiguous results.

IGDB requires a Client ID and Client Secret. TMDB requires a v3 API key. AniList and the book lookup services do not require credentials.

### Progress Tracker

Update reading and viewing progress for games, anime, books, and movies.

- Run **Update progress for active game, anime, or book note**.
- Or use the pie-chart ribbon icon or **Open manager panel**.

The progress panel shows the title and cover, a percentage bar, a numeric input, and increment/decrement controls.

| Media type | Progress source | Completion behavior |
| --- | --- | --- |
| Games | Numbered `## Chapters` checklist or manual chapter count | Sets `status` to completed and `finished` to today |
| Books | Numbered `## Chapters` checklist or manual chapter count | Sets `status` to completed and `finished` to today |
| Anime | Numbered `## Episodes` checklist or manual episode count | Sets `status` to completed and `finished` to today |
| Movies | Daily plan entry: `Watch [[Note]]` | Available in Daily Notes planning |

Books can refresh chapter titles from Open Library by ISBN or exact title. Anime episode titles can be refreshed from the configured tracker.

### Daily Notes

Daily Note features are centered around notes marked with `type: [[🗓️]]`.

#### Today Dashboard

Use **Open Today dashboard** or the calendar-check ribbon icon to open the focused daily view.

- Browse dates with a compact weekly calendar strip and return to today.
- **Jotting** captures a quick note directly in today's monthly timeline. Type `[[` to search vault notes by name or path, use the arrow keys to select a suggestion, and press Enter or Tab to insert the wikilink.
- Send entries with Command+Enter (Control+Enter on Windows/Linux) or the send icon. The input has a live minutes-and-seconds clock.
- **Tasks** displays open tasks on the left and checked tasks on the right, with a subtle center divider, compact rows, and completion counts. Check or uncheck tasks directly; the dashboard saves the checkbox to the daily note, updates the timeline, and moves the task between columns without reloading the view.
- **Trackers** renders the selected note's tracker section in a matching frame. Its checkboxes are read-only.
- Click the Tasks or Trackers heading to open the corresponding Markdown section in the selected daily note. Add or edit tasks in the source note or use the Daily Note Planner.

The dashboard also provides five tabs:

- **Today** - Jotting, interactive tasks, trackers, and timeline.
- **Stream** - Timestamped entries from daily note bodies, grouped by date, newest dates first.
- **Review** - Historical note bodies without frontmatter.
- **Clips** - HTTP(S) links, `#clip` lines, and content under Clips, Links, or Interesting Information headings.
- **Overview** - Daily task, tracker, timestamped-entry, clip, and configured activity totals.

Historical tabs load ten notes at a time and remain read-only.

#### Task Planner

Use **Open manager panel** on a daily note to plan the next item for in-progress media.

The planner:

- Finds in-progress games, books, and anime.
- Adds the next chapter or episode to the daily Tasks section.
- Finds in-progress movies and adds `Watch [[Movie]]`.
- Sorts planned items by media type: games, books, anime, movies.
- Appends tasks to `## 📋 Tasks`.

The Overview tab can summarize configured activity properties already recorded in daily notes.

#### Timeline

The monthly Markdown notes in `🍵 Mindset/Timelines/YYYYMM.md` are the timeline source. Each day's entries are stored under its `## YYYY-MM-DD` heading.

- Jotting saves a timestamped entry in the monthly note. The text and wikilinks are retained.
- Automatic logging records only checkbox transitions within the `## 📋 Tasks` section. Checking an existing task creates a `Checked` entry; unchecking removes its latest matching entry. Adding or deleting tasks, editing trackers, and other note operations do not generate activity logs.
- Changes made in the note editor are recorded when leaving the note, switching to Reading view, or invoking **Finish editing and update timeline**. Dashboard checkbox changes are recorded when saved.
- Manual additions, edits, or deletions of timestamped Markdown entries refresh the dashboard automatically.
- Legacy JSONL data is imported for dates missing from Markdown and retired with a `.migrated` suffix. Existing Markdown dates take precedence. New JSONL files are not created.
- Timeline entries remain available as ordinary Markdown after plugin removal.

Example monthly note:

```markdown
## 2025-01-01

- 09:15 · Checked · Review [[Example Note]]
- 10:20 · Prepare meeting agenda.
```

Apple Calendar is available on macOS with the optional helper app:

1. Build with Xcode Command Line Tools.
2. Deploy with `./deploy.sh`, or copy `build/Manager Calendar.app` alongside `main.js`.
3. Select **Connect Apple Calendar** in the Today dashboard.
4. Grant Calendar access to **Manager Calendar**.

The helper reads all-day, overlapping, and recurring events for the selected date, and saves the schedule snapshot to the monthly timeline. Use **Refresh schedule** to refresh it or **Disconnect** to stop fetching events. The saved schedule can still be read from Markdown.

#### Journals Feed

Use **Open journals** or the calendar-days ribbon icon to browse all daily notes in a continuous, newest-first feed.

- Daily notes are identified by `type: [[🗓️]]`.
- Frontmatter properties are omitted from the feed.
- Older notes load as the feed is scrolled.
- Clicking a date opens the source note.

#### Daily Task Formatting

Completed checklist items in daily notes are automatically wrapped in `~~strikethrough~~`. Unchecking a task removes the formatting.

### Media Library

Open the dedicated workspace panel with **Media Library: Open panel** or the library ribbon icon.

The library supports:

- All media
- Games
- Books
- Anime
- Movies

The All view combines totals, completion statistics, category counts, and searchable media cards. The category views provide status, origin, platform, creator, title, alias, and category-specific sorting and filters.

| Category | Note type | Card details |
| --- | --- | --- |
| Games | `[[🎮]]` or `type: game` | Platforms, playtime, last played, chapter progress, PSN state |
| Movies | `[[🎬]]` or `type: movie` | Director, origin, rating, watched status |
| Anime | `[[📺]]` or `type: anime` | Studio, origin, episode progress |
| Books | `[[📚]]` or `type: book` | Author, origin, chapter progress |

- Click a card to open its note.
- Right-click or long-press a card for progress or watched actions.
- Shift+F10 opens the same context menu from the keyboard.
- The default status filter is In progress. The All view groups in-progress items by media type: Games, Books, Anime, and Movies.
- Completed items are sorted by finished date, newest first, and grouped by month in the grid.
- Games provide Grid and Showcase views. Showcase displays completed games ordered by finished date, newest first.
- Showcase uses covers in a carousel, with swipe, drag, keyboard, button, and slider controls. It automatically advances every five seconds, loops, and respects reduced-motion preferences.
- PSN synchronization is available on supported desktop versions.

Status conventions:

- `status: false` means Playing, Watching, or Reading.
- `status: true` means Completed.
- An unset status becomes On hold when progress exists, otherwise Not started.

### PlayStation Sync

Synchronize played-game history with existing Markdown game notes.

This feature requires Obsidian desktop 1.11.4 or later.

1. Set the game note folder under **Settings → Obsidian Manager → Media Library**.
2. Sign in to PlayStation in your browser.
3. Copy the `npsso` value from Sony's NPSSO endpoint.
4. Add the NPSSO value and a community-documented PSN OAuth authorization header or client secret to Obsidian's local SecretStorage.
5. Run **Game Library: Sync PlayStation games**.
6. Review and select the proposed field changes before applying them.

| Property | Type | Meaning |
| --- | --- | --- |
| `psn_id` | Text | PSN title or edition identifier |
| `playtime` | Number | Cumulative hours, rounded to two decimals |
| `last_played` | Date | Local date of the latest play session |
| `synced` | Date | Date synchronization was applied |

Notes are matched in this order:

1. Existing `psn_id`
2. Exact normalized title
3. Exact alias

Ambiguous matches, conflicting edition IDs, and titles associated only with non-PlayStation platforms are excluded. Missing remote values do not clear existing note fields.

> PlayStation Sync uses unofficial, community-documented endpoints. Tokens are sent only to Sony/PlayStation HTTPS endpoints. Obsidian SecretStorage keeps credential values local, and no background synchronization or telemetry is added.

## Installation

Obsidian Manager supports desktop and mobile. PSN synchronization is desktop-only. Apple Calendar integration is available on macOS with the native helper.

Download or build the plugin, then place it in:

```text
.obsidian/plugins/obsidian-manager/
```

The installed plugin folder requires:

- `manifest.json`
- `main.js`
- `styles.css`
- `config/` when included
- `Manager Calendar.app` for Apple Calendar integration on macOS

## Development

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

## Settings

Open **Settings → Community plugins → Obsidian Manager** to configure:

- Cover property and cover-image folder mappings
- Property, Question, and Noun organization rules
- Text-normalization conversion rules
- IGDB and TMDB credentials
- Metadata match selection and Traditional Chinese alias behavior
- Media Library folders
- PSN SecretStorage references
- Daily activity properties and step size

Plugin credentials and settings are stored in the vault-local `data.json` except for PSN secrets, which remain in Obsidian SecretStorage. Do not commit real vault paths, note content, credentials, API keys, or personal data.
