# Features

Full feature and settings documentation for Obsidian Manager. See [README](../README.md) for installation and quick start.

## Modules

### Organizer

Move and clean up vault content without editing note bodies.

- **Image Organizer** - Moves root-level images into configured folders or the default Assets folder.
- **Note Organizer** - Moves root-level notes by frontmatter property, question filename, or noun category.
- **Property History Cleaner** - Removes unused historical property values from the configured property vocabulary.
- **Text Normalization** - Converts full-width characters in the selected text or active Markdown note.

Run **Organize vault files** from the Command Palette or use the folder ribbon icon.

#### Organizer rules

- Cover property: `cover` by default.
- Image formats: PNG, JPG, JPEG, GIF, WebP, BMP, and SVG.
- Remote and `data:` cover URLs are not moved.
- Existing files in folders are left untouched.
- Root-level images use their creation timestamp in UTC as the filename. If an image has no creation time, Manager uses its last modified time when available. Names already in use receive a numeric suffix.
- Embedded and cover image rules choose the destination first. Other root-level images go to `☁️ Infras/Assets`.
- Embedded-image folder rules are stored in `config/organizer-rules.json` and can also be edited in **Settings → Organizer → Embedded image rules**.

Root-level Markdown notes are processed in this order:

1. **Properties** - The first matching configured frontmatter reference determines the destination.
2. **Types** - Unmatched notes with `type: [[💻]]` (or `type: dev`) move to `💻 Devs`.
3. **Questions** - Unmatched filenames ending in `?` or `？` move to the configured Question folder.
4. **Nouns** - Remaining notes move to the configured Noun folder.


### Workspace Navigation

Click or double-click a Markdown note in the File Explorer to focus its existing tab if it is already open, even when the current tab is pinned. Unopened notes follow Obsidian’s normal behavior. Modifier clicks (such as Cmd/Ctrl-click to open another tab) and other sidebar actions retain their native behavior. Existing duplicate tabs are not closed.

### Note Link Emoji

Set a note's `emoji` property to show it before links to that note in Reading view and Live Preview. For example, a note named Example with `emoji: 📰` makes `[[Example]]` appear as **📰 Example**. The underline includes the emoji, and you can click it to open the linked note. Wikilink aliases and Markdown-style link labels keep their text after the prefix. The saved Markdown stays intact.

### Devs Dashboard

Click the code icon in the ribbon or run **Open Devs dashboard** to browse the `💻 Devs` folder and its subfolders. Use **Aliases** in the dashboard header to show or hide aliases below note titles. Manager remembers your choice for the vault. Category pills appear only in **All notes**. Select a note to open it directly. Use the category sidebar or the dropdown in narrower panes to filter the list. Search matches note names, paths, and metadata within the selected category. Search for `Scalability, Reliability` to match either keyword or `Scalability Reliability` to require both. Select **×** in the search field to clear the query. Switch between **A–Z** and **Recent** to sort by title or last edited, with the newest notes first by default. Categories come from the `category` property, with the folder or Uncategorized used when the property is empty.

Use **New note** to create and open a Markdown note in the Devs folder. You can assign a category before creating it. Drag a note onto a category in the sidebar to add that category. The note keeps its existing categories, including one inferred from its folder. Notes with a `parent` link appear beneath their parent. Use the chevron on a parent row to collapse or expand its branch. Filters show matching notes with their ancestors and keep your unfiltered branch settings. Drag a note onto another note to set its parent. To add each note to the other's `related` property, click the link button on the first note, then click the link button on the second. Hover or focus a note to see connectors for its related notes in the current list. The tree guide already marks direct parent and child connections. To replace one category or create a new one, right-click, touch and hold, or press **Shift+F10** on the focused note and choose **Move to category**. These actions preserve the files' locations. Use **Undo** in the Devs header to revert the last parent, category, or related-link edit made in the open dashboard.

Open an unresolved link such as `[[New Topic]]` from a note in Devs to create and open the linked note at the top level of the Devs folder. Manager uses `📇 Dev.md` or `Dev.md` from the folder configured in Obsidian’s **Templates** settings. Links that already resolve and explicit folder paths use Obsidian’s usual behavior.

### Cover Preview

Typing `[[` in the Markdown editor or dashboard Log shows compact cover thumbnails beside matching notes when a cover is available. The title and folder location are stacked in a text column beside the vertically centered cover, including in native suggestion layouts. Suggestions without covers remain text-only, and normal selection and keyboard navigation are preserved. Log and supported native wikilink suggestions show case-insensitive contiguous title matches (including native aliases) when available. If none exist, literal path matches are used, then fuzzy matches as a fallback. All results within the selected set use the same recency order: recently opened notes first in Obsidian’s history order, then other notes by modification time, newest first. All direct title matches have equal relevance regardless of where the query appears in the title. With no query, the same recency order applies to all notes. Native ignored-file downranking is preserved. Native aliases, heading and block navigation remain intact; unfamiliar native suggestion implementations fall back to Obsidian’s default ranking.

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
| `type: [[📚]]` | Google Books, Open Library, Wikidata | `author`, `origin`, `released`, `cover`, `aliases` |
| `type: [[🎬]]` | TMDB | `origin`, `director`, `series`, `released`, `cover`, `aliases` |

- Existing fields are preserved.
- Book searches support `Title - Author` for more specific results.
- Game aliases use verified publisher titles when available in the plugin, then look for Traditional Chinese titles on Wikidata. Anime aliases can use Traditional Chinese, with Bangumi as an additional cover fallback.
- Movie aliases prefer Hong Kong, Taiwan, or Singapore Traditional Chinese translations.
- Series names are linked only when a matching series note exists in `☁️ Infras/Options/Series`.
- A match-selection mode can be enabled for ambiguous results.

IGDB requires a Client ID and Client Secret. TMDB requires a v3 API key. AniList and the book lookup services do not require credentials.

### Progress Tracker

Update reading and viewing progress for games, anime, and books. Movie notes can reset their status.

- Run **Update progress or reset status for active media note**.
- Or use the pie-chart ribbon icon or **Open manager panel**.

The progress panel shows the title and cover, a percentage bar, a numeric input, and increment/decrement controls.

| Media type | Progress source | Completion behavior |
| --- | --- | --- |
| Games | Numbered `## Chapters` checklist or manual chapter count | Sets `status` to completed and `finished` to today |
| Books | Numbered `## Chapters` checklist or manual chapter count | Sets `status` to completed and `finished` to today |
| Anime | Numbered `## Episodes` checklist or manual episode count | Sets `status` to completed and `finished` to today |
| Movies | Status reset | Sets `status` to empty |

Books can refresh chapter titles from Open Library by ISBN or exact title. Chapter checklists under `## Chapters` headings can include leading or trailing emoji. The currently selected chapter title renders inline Markdown such as bold and strikethrough. Anime episode titles can be refreshed from the configured tracker.

Games without a chapter count or checklist can still open the progress panel, so their status can be suspended. Add `chapters` or a numbered `## Chapters` checklist to record game progress. Movie notes open a status-only dialog that clears `status` without changing progress fields.

### Daily Notes

Daily Note features are centered around notes marked with `type: [[🗓️]]`.

#### Today Dashboard

Use **Open Today dashboard** or the calendar-check ribbon icon to open the focused daily view.

- Select a date in the weekly calendar strip or use the arrows to move one day at a time. The refresh button returns to today.
- **Create a log** in the Timeline header focuses the **Log** composer for the selected date. The composer shows at least three lines and preserves multiline entries as line breaks in one Timeline item. Log captures a quick note directly in that date's monthly timeline. Type `[[` to search vault notes by name or path, use the arrow keys to select a suggestion, and press Enter or Tab to insert the wikilink.
- Send entries with Command+Enter (Control+Enter on Windows/Linux) or the send icon. Use the clock icon to record an earlier activity at one time. The default is the most recent completed half-hour (for example, at 14:34 it is 14:30). Use the −/+ controls to move the selected time by 15 minutes, choose a half-hour suggestion, or enter exact minutes. Select an earlier date to add an entry to that day.
- **Timeline** orders entries by their timestamp, newest first. It immediately reorders after a new entry or an edited timestamp.
- **Tasks** displays open tasks on the left and checked tasks on the right, with a subtle center divider, compact rows, and completion counts. Check or uncheck tasks directly; the dashboard saves the checkbox to the daily note and moves the task between columns without reloading the view.
- Click the label or icon in the Tasks heading to open the corresponding Markdown section in the selected daily note with a collapsed cursor in editing mode. Add or edit tasks in the source note or use the Daily Note Planner.

The dashboard provides four tabs:

- **Today** - Log, interactive tasks, and timeline.
- **Timeline** opens at today and shows yesterday alongside it when space allows. Swipe horizontally with two fingers on a Mac trackpad to browse earlier days. Reaching the left edge loads more history. Use the arrows to move the view one day at a time, including into future dates. The current day is highlighted whenever visible.
- **Review** - Historical daily notes on a date rail, with framed sections, full weekday names, and monochrome dashboard heading icons. Click a section title, such as Tasks or Trackers, to open that date's source note at the matching heading.

Review loads ten notes at a time and remains read-only. Timeline reads saved activities and calendar snapshots without automatically fetching or saving new calendar events. Each start time matches its timeline dot. Entries without a configured color use the theme’s neutral dot color.

The dashboard header has two actions. **Refresh** reloads the current tab at today, and **Open daily note** opens the note for the date shown in the header.

#### Task Planner

Use **Open manager panel** on a daily note to plan the next item for in-progress media.

The planner:

- Finds in-progress games, books, and anime.
- Adds the next chapter or episode to the daily Tasks section.
- Finds in-progress movies and adds `Watch [[Movie]]`.
- Sorts planned items by media type: games, books, anime, movies.
- Appends tasks to `## 📋 Tasks`.

#### Timeline

The monthly Markdown notes in the configured **Settings → Daily Dashboard → Timeline folder** are the timeline source. The default folder is `🍵 Mindsets/Timelines`, and files are named `YYYYMM.md`. Each day's entries are stored under its `## YYYY-MM-DD` heading.

- Dashboard action buttons use icons with descriptive tooltips. View tabs retain text labels and highlight the selected tab with a subtle background and accent color. Date selectors and note links retain their readable labels.
- If a trailing timeline block has missing closing markers, Log repairs unambiguous incomplete blocks before saving. Existing activities are retained. Save errors include the reason while preserving the draft.
- Click the timeline dot to edit an activity title or time. Times use 24-hour HH:mm notation in the dashboard and Log. Apple Calendar snapshots remain managed by calendar refresh.
- Timeline edit windows provide −/+ 30-minute time controls and `[[` note suggestions. Logged entries also provide a delete action; other timeline sources remain read-only.
- Timeline entries display as compact, single-time activities. Existing Markdown ranges are preserved but shown at their starting time.
- The Timeline centers each duration label between the two consecutive timestamps it measures. All-day entries are excluded. Summary totals credit each gap to the activity at its start.
- Open **Summary** to see daily totals by linked note. The summary uses the primary note or the first resolvable attachment. Unlinked activities have their own row, and entries at the same time that point to different notes share an interval under **Simultaneous activities**.
- The Timeline view reserves space for complete `HH:mm` timestamps in every day column.
- The timeline line and dot use the activity's linked note color when available. Set the note's `color` to a CSS value such as `"#0088FF"`, or choose a color note with a valid `code` property. Quote hex values in YAML because `#` starts a comment. Note color changes update the open dashboard immediately. If the primary link has no color, the first attached note with a color supplies it.
- Timeline links use their saved note titles. The Timeline does not add folder-based emoji or apply folder color rules. Note-level `color` properties still color linked activities and schedule items.
- Wikilinks in timeline activity titles are clickable internal links with their brackets hidden. Link aliases and heading or block references are supported; editing retains the original Markdown syntax.
- Related notes already attached to an activity appear beneath it and remain saved as Markdown wikilinks for backlinks. Edit the title or time in the timeline editor. Type `[[` in Log or the editor to search for and insert an inline wikilink.
- Log saves a timestamped entry in the monthly note. Backdated entries are stored as `13:00 · Example activity` under the selected date. The text and wikilinks are retained.
- Task checkbox changes do not create, remove, or alter timeline entries. Log is currently the only automatic timeline capture rule.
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
3. Open the Today dashboard's **More options** menu and select **Connect Apple Calendar**.
4. Grant Calendar access to **Manager Calendar**.

The helper reads all-day, overlapping, and recurring events for the selected date, and saves the schedule snapshot to the monthly timeline. Use **Refresh schedule** or **Disconnect Apple Calendar** in the same menu. The saved schedule can still be read from Markdown.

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
- Anime
- Movies
- Books

The All view combines totals, completion statistics, category counts, and searchable media cards. The category views provide status, origin, platform, creator, title, alias, and category-specific sorting and filters.

The compact dashboard-inspired layout uses small cover cards, dense responsive grids, and lightweight category and status tabs so more media is visible at once while retaining the existing card metadata and actions.

On phones, the Media Library shows two cards per row. Swipe the category and status rows to see more options. Search is always visible, and **Filters** opens sorting, grouping, and layout controls.

| Category | Note type | Card details |
| --- | --- | --- |
| Games | `[[🎮]]` or `type: game` | Platforms, playtime, last played, chapter progress, PSN state |
| Movies | `[[🎬]]` or `type: movie` | Director, origin, rating, watched status |
| Anime | `[[📺]]` or `type: anime` | Studio, origin, episode progress |
| Books | `[[📚]]` or `type: book` | Author, origin, chapter progress |

- Click a card to open its note.
- Right-click or long-press a card for progress, watched, or schedule actions.
- Shift+F10 opens the same context menu from the keyboard.
- The default status filter is In progress. The All view groups in-progress items by media type: Games, Books, Anime, and Movies.
- Completed items are sorted by finished date, newest first, and grouped by month in the grid.
- Games provide Grid and Showcase views. Showcase displays completed games ordered by finished date, newest first.
- In the Games tab, **Library statistics** ranks platforms and origins by game count and lists the most-played games.
- In the Games grid, choose **Group by platform** to see games under each platform listed on their note. Games with no platform appear under **Platform not set**.
- Use **Include DLC** on the Games page to show or hide notes marked `dlc: true`.
- In the Books grid, choose **Group by category** to group books by their `category` property. Books with several categories appear in each group. Books without a category appear under **Uncategorized**.
- Media cards show a small status dot at the top-right of the cover: green for in-progress items and purple for completed items. Game cards display a **DLC** label below the title for notes with `dlc: true`, alongside the version when provided. Store versions such as `1.10` as text to keep the trailing zero.
- Showcase uses covers in a carousel, with swipe, drag, keyboard, button, and slider controls. It automatically advances every five seconds, loops, and respects reduced-motion preferences.
- Refresh reloads the library. On the Games tab, open **Sync** and choose **Steam**, **PlayStation**, or **Nintendo Switch**. Nintendo Switch opens the play-history JSON import. Review matching note updates before applying them.
- Game cards and sync previews show total hours across PlayStation, Steam, and Nintendo. The preview uses the incoming hours for the platform being synced.
- Choose **Create note** for a game that has no matching note. Manager copies your game template into the configured Games folder and sets the filename and `title` from the game’s name. Sync again to apply play history. Set **Game note template** under **Media Library → Media folders**, or use **📇 Game.md** or **Game.md** in the configured Obsidian Templates folder.

Status conventions:

- `status: false` means Playing, Watching, or Reading.
- `status: true` means Completed.
- An unset status becomes On hold when progress exists, otherwise Not started.

### Schedule

Use the **Schedule** button in the Media Library header or run **Schedule: Open panel** to open Schedule in its own workspace tab. Weeks start on Sunday, and weekly dividers align with the Sunday date dots. Scroll left or right, use the arrows to move a week at a time, or jump with the date picker and **Today** button. A vertical line marks today when it is in view.

Schedule keeps your place in the timeline when you open a note and return to the tab.

Multi-day bars run from the start-date dot to the target-date dot. Finished bars end at the recorded completion date, and single-day plans occupy one date column. Bars show the note’s cover when available and use the note’s `color` property when set. Active bars use that color for the fill. Finished bars use it for the outline and take their neutral fill from the Obsidian theme. Click a bar to open its note or use its calendar button to edit the dates. Editing a finished bar updates the selected period in the note’s history.

Choose **Manage schedule** to browse covers and search in-progress games, books, anime, and movies by title or alias. The picker uses `status: false`, like the Daily Note Planner. You can also choose **Manage schedule** from a media card’s menu. Select a start date and an optional target date, then save. The plan is stored in the selected note’s `start` and `target` properties. Completion dates and history are preserved when editing a plan.

Saving in the schedule modal adds any missing `start`, `target`, and `history` properties. Dates go immediately after `status`, or before `finished` if `status` is absent. `history` is always the last property, after `tags` when present.

### PlayStation Sync

Synchronize your PSN account's played-game history with existing Markdown game notes. Games can still sync after you uninstall them from your console, as long as PSN returns them in your play history.

This feature requires Obsidian desktop 1.11.4 or later.

1. Set the game note folder under **Settings → Manager → Media Library → Media folders**.
2. Sign in to PlayStation in your browser.
3. Copy the `npsso` value from Sony's NPSSO endpoint.
4. Add the NPSSO value and a community-documented PSN OAuth authorization header or client secret to Obsidian's local SecretStorage.
5. Choose **Sync → PlayStation** on the Games tab, or run **Game Library: Sync PlayStation games**.
6. Review and select the proposed field changes before applying them.

The preview shows PlayStation artwork when available. Use **Copy ID** on any row to copy its title ID into a note’s `psn_id` property. You can also select and copy the preview text.

| Property | Type | Meaning |
| --- | --- | --- |
| `psn_id` | Text | PSN title or edition identifier |
| `psn_playtime` | Number | Cumulative hours, rounded to two decimals |
| `psn_last_played` | Date | Local date of the latest play session |
| `psn_synced` | Date | Date synchronization was applied |

Notes are matched in this order:

1. Existing `psn_id`
2. Exact normalized title or alias
3. Known PlayStation short title, such as `Spider-Man Remastered` for `Marvel’s Spider-Man Remastered`

The library can still read the legacy PlayStation fields `playtime`, `last_played`, and `synced` when their `psn_` equivalents are absent.

Ambiguous matches, conflicting edition IDs, and titles associated only with non-PlayStation platforms are excluded. Missing remote values do not clear existing note fields.

> PlayStation Sync uses unofficial, community-documented endpoints. Tokens are sent only to Sony/PlayStation HTTPS endpoints. Obsidian SecretStorage keeps credential values local, and no background synchronization or telemetry is added.

### Steam Sync

Steam sync uses Steam's owned-games API and requires Obsidian desktop 1.11.4 or later.

1. Under **Settings → Manager → Media Library**, set your 17-digit **SteamID64**.
2. Create a Steam Web API key and save it as an Obsidian SecretStorage secret.
3. Select that secret as the **Steam Web API key**.
4. Open the Games tab and choose **Sync → Steam**, or run **Media Library: Sync Steam games**.
5. Review the cover and proposed updates for each match. For notes with a different title, use **Copy ID**, paste the Steam App ID into the note’s `steam_id` property, and sync again. The ID takes priority over title matching.

Steam data is stored in `steam_id`, `steam_playtime`, `steam_last_played`, and `steam_synced`. Steam requires your game details to be visible to the API key. The library adds Steam and Nintendo playtime to `psn_playtime` for display without overwriting another platform's data.

### Nintendo Switch Import

Nintendo import is local and does not request Nintendo credentials. Open the Games tab, choose **Sync → Nintendo Switch**, or run **Media Library: Import Nintendo play history**, then choose a JSON file in this format:

```json
{
  "games": [
    {
      "title": "Example Game",
      "playtime_hours": 42.5,
      "last_played": "2026-12-10"
    }
  ]
}
```

`id` and `aliases` are optional. If `id` is omitted, Manager derives a stable ID from the title. Review and apply the preview to write `nintendo_playtime`, `nintendo_last_played`, and `nintendo_synced` to matching game notes.
Use `YYYY-MM-DD` for `last_played`; ISO timestamps are also accepted and stored as their written calendar date. Invalid calendar dates are rejected.
Unmatched games can be linked to an existing note directly in the preview, using the search field and the note cover when available. Manager remembers those links in its plugin settings, even when the imported title differs from the note title. Use **Create note** for games that do not have a note yet; colons in generated filenames become ` - ` (for example, `Animal Crossing - New Horizons.md`). No Nintendo-specific ID property is required.

## Settings

Open **Settings → Manager** to configure the plugin. Use the search field to filter sections and settings by their labels or help text. Property rules, embedded-image rules, cover-image rules, conversion rules, and external-service credentials each open on a separate page. Use **+** to add a rule and the top-left back arrow to return to Manager settings.

All vault-folder fields list matching folders as you type. Select a suggestion to store its vault-relative path, or type a new destination path where the feature supports creating folders.

Available settings include:

- Cover property and cover-image folder mappings
- Property, Question, and Noun organization rules
- Text-normalization conversion rules
- Timeline storage
- IGDB credentials, available from the **Catalog credentials** subpage
- Metadata match selection and Traditional Chinese alias behavior
- Media Library folders, available from the **Media folders** subpage
- PlayStation authentication and Steam API credentials, available from the **Game platform credentials** subpage
- Daily activity properties and step size

Plugin credentials and settings are stored in the vault-local `data.json` except for PlayStation and Steam secret references, which remain in Obsidian SecretStorage. Do not commit real vault paths, note content, credentials, API keys, or personal data.
