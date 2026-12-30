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

### Devs

Click the code icon in the ribbon or run **Open Devs** to browse the `💻 Devs` folder and its subfolders. Aliases always appear beneath the note title when present. Category pills appear only in **All notes**. Select a note to open it directly. Use the category sidebar or the dropdown in narrower panes to filter the list. Search matches note names, paths, categories, tags, and related-note metadata within the selected category. Search for `Scalability, Reliability` to match either keyword or `Scalability Reliability` to require both. Select **×** in the search field to clear the query. Switch between **A–Z** and **Recent** to sort by title or last edited, with the newest notes first by default. Categories come from the `category` property, with the folder or Uncategorized used when the property is empty.

Saved Devs and Podcasts tabs recover if Obsidian restores them before the dashboard view is ready. Deferred tabs are repaired when opened.

Use **New note** to create and open a Markdown note in the Devs folder. You can assign a category before creating it. Drag a note onto a category in the sidebar to add that category. The note keeps its existing categories, including one inferred from its folder. Notes with a `parent` link appear beneath their parent. Use the chevron on a parent row to collapse or expand its branch. Filters show matching notes with their ancestors and keep your unfiltered branch settings. Drag a note onto another note to set its parent. To add each note to the other's `related` property, click the link button on the first note, then click the link button on the second. Hover or focus a note to see connectors for its related notes in the current list. The tree guide already marks direct parent and child connections. To replace one category or create a new one, right-click, touch and hold, or press **Shift+F10** on the focused note and choose **Move to category**. These actions preserve the files' locations. Use **Undo** in the Devs header to revert the last parent, category, or related-link edit made in the open dashboard.

Open an unresolved link such as `[[New Topic]]` from a note in Devs to create and open the linked note at the top level of the Devs folder. Manager looks for `💻 Dev.md`, `📇 Dev.md`, or `Dev.md` from the folder configured in Obsidian’s **Templates** settings. Links that already resolve and explicit folder paths use Obsidian’s usual behavior.

### Mindsets Dashboard

Open **Mindsets dashboard** from the ribbon or Command Palette to browse notes in `🍵 Mindsets`. Folder tabs appear above the list with folder emojis and names, and **All** shows notes from the selected folders together. The dashboard shows folder counts and lets you search titles and metadata, filter by folder or with the **All**, **Active**, and **Done** status buttons, and sort by title or last edited. Search terms separated by commas are alternatives. A folder emoji appears beside each note title, with tags on the right side of the row. Select a tag to filter the current folder tab. The selected tag appears beside search and can be cleared there. To link two notes, click the link icon on the first note, then click the link icon on the second. The dashboard adds each note to the other’s `related` property. Use **Settings → Manager → Vault folders → Mindsets** to choose which folders the dashboard manages. The selection controls the folders shown and the destinations available when creating notes. Use **New note** to create a note in a selected folder. The dashboard header also has a Mindsets icon button.

### Infras

Use the cloud icon in the ribbon or run **Open Infras**. Enable its Dashboard shortcut under **Settings → Manager → Dashboard icons** if you want it in the header. The Overview shows pinned files and previews of Bases and Templates when those folders exist. Star a file to pin it, or use a folder tab to browse its contents. Search from Overview to find resources across Infras, or search from a folder to limit results to that branch. Pins follow file and folder renames in Obsidian. Set the root in **Settings → Manager → Vault folders → Infras folder**. Manager updates the saved path when you rename or move the selected folder in Obsidian, including when a parent folder moves.

### Books and Games dashboards

Open **Books** or **Games** from the main Dashboard header, the ribbon, or the Command Palette. Each opens in its own workspace tab and uses the same game and book folders as Library. Set those folders under **Settings → Manager → Vault folders**.

Open **Characters** from the main Dashboard header, the ribbon, or the Command Palette to browse Markdown notes in the folder configured under **Settings → Manager → Vault folders → Character notes folder**. It does not require a particular `type`. The dashboard shows the `name` (or note filename), cover, aliases without parentheses, series, ratings (including numeric values), tags, and linked characters. Aliases appear beside the name; rating, series, tags, and linked-character chips share one row beneath it, with the heart rating chip before the series chips. Linked characters use blue chips. Search across these fields, filter by series, and sort alphabetically, by recently modified notes, or by rating (highest first).

Open **Anime**, **Movies**, or **Podcasts** from the ribbon or Command Palette. Devs and Podcasts recover stale dashboard tabs during workspace restoration or when opened from the ribbon or Command Palette. To add shortcuts to the Dashboard header, enable them under **Settings → Manager → Dashboard → Dashboard icons**.

- **Anime** and **Movies** use the Games dashboard layout with cover thumbnails, aliases, creator chips, origins, status filters, and a Schedule panel. Both dashboards filter by series and origin. Anime shows episode progress. Movies offers **Mark watched** and **Reset status**. Both dashboards can fill metadata and edit plan dates.
- **Podcasts** uses the Devs layout with category filters, aliases, A–Z and Recent sorting, parent and child notes, related notes, and undo for dashboard edits. Devs and Podcasts also remember their **Display aliases** setting per dashboard and use separate lines for the title, aliases, and category chips. Create podcast notes from the dashboard or browse existing notes in the configured Podcasts folder under **Settings → Manager → Vault folders**.


Games and Books show cover thumbnails beside note titles when cover artwork is available. Game rows show studio, tracked playtime, and DLC as chips below the title when those details are available. Creator, playtime, and DLC chips use distinct colors. Book rows show author chips below the title and use the same status indicators as Games. Both dashboards show origin flags before the title. Books can be filtered by category. Games has collapsible Platforms, Series, and Origins filters. Series reads the game note’s `series` property. On dashboards with a filter sidebar, each section shows the five most frequent values and keeps the current selection visible. Use **…** to reveal the rest. The filters can be used together. The DLC dropdown shows all entries, base games, or DLC only. Its status buttons are **All**, **Playing**, **Completed**, **On hold**, and **Not started**. Use the sidebar or the dropdown in a narrow pane, then combine that filter with status and search. Search includes titles, aliases, creators, tags, and related media metadata such as platform or origin. Sort by **A–Z** or **Recent**. Titles truncate to one line. The **Display aliases** translation button saves its setting for each dashboard across Obsidian restarts. When enabled, aliases occupy the next line when present, followed by metadata chips. Chapter and episode progress appear as chips. Status uses a colored indicator and a plain label on the metadata row. Right-click a note row or focus it and press **Shift+F10** to update progress, manage its schedule, or fill metadata.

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
| `type: [[🎮]]` | IGDB | `studio`, `origin`, `platform`, `series`, `released`, `cover`, `banner` |
| `type: [[📚]]` | Google Books, Open Library, Wikidata | `author`, `origin`, `released`, `cover` |
| `type: [[📺]]` | AniList, Bangumi | Studio, episodes, release date, cover, aliases |
| `type: [[🎬]]` | TMDB | Director, origin, series, release date, cover, aliases |

- Existing fields are preserved. Game banners use landscape IGDB artwork when available, with a landscape screenshot as fallback. Book catalogs supply covers.
- Book searches support `Title - Author` for more specific results.
- Enable **Fill Traditional Chinese aliases** under **Settings → Manager → Metadata filling** to fill blank `aliases` for games and books with a Traditional Chinese title when available. It prefers Hong Kong titles, then Taiwan and general Traditional Chinese titles. It converts a general Chinese title when needed and preserves existing aliases.
- Series names are linked only when a matching series note exists in `☁️ Infras/Options/Series`.
- A match-selection mode can be enabled for ambiguous results.

Movie metadata uses TMDB and requires a v3 API key under **Metadata filling → Catalog credentials**. Anime metadata uses AniList and Bangumi. IGDB requires a Client ID and Client Secret. Book and anime lookup services do not require credentials.

### Progress Tracker

Track chapters for books and games, track anime episodes, and reset movie status.

- Run **Update progress or reset status for active media note**.
- Or use the pie-chart ribbon icon or **Open manager panel**.

The progress panel shows the title and cover, a percentage bar, a numeric input, and increment/decrement controls.

| Media type | Progress source | Completion behavior |
| --- | --- | --- |
| Games | Numbered `## Chapters` checklist or manual chapter count | Sets `status` to completed and `finished` to today |
| Books | Numbered `## Chapters` checklist or manual chapter count | Sets `status` to completed and `finished` to today |

Anime can refresh its numbered episode checklist from MyAnimeList through Jikan. Use **Mark watched** in the Library to complete a movie and move its active plan into schedule history. Metadata Filler uses the note filename when the title property is blank.

Books can refresh chapter titles from Open Library by ISBN or exact title. Chapter checklists under `## Chapters` headings can include leading or trailing emoji. The currently selected chapter title renders inline Markdown such as bold and strikethrough.

Games without a chapter count or checklist can still open the progress panel, so their status can be suspended. Add `chapters` or a numbered `## Chapters` checklist to record game progress.

The ribbon menu lists **Open Dashboard** by name so you can show or hide its icon.

### Daily Notes

Daily Note features are centered around notes marked with `type: [[🗓️]]`.

#### Dashboard

Use **Open Dashboard** or the dashboard ribbon icon to open the focused daily view.

- Use the compact Media Library and Devs icon buttons in the header to open those dashboards.
- Select a date in the weekly calendar strip or use the arrows to move one day at a time. The refresh button returns to today.
- On macOS, saving a new Dashboard Timeline log immediately starts a count-up reminder at the top left of the screen. It stays above other windows without taking keyboard focus. Saving another log restarts it with the new activity. Click **×** to stop the reminder. When Obsidian opens, the reminder automatically resumes from the logged start time of today’s latest activity. If today has no logs, it stays closed. You can also reopen the reminder with the timer icon beside the latest Timeline log. The icon reads the latest saved title and start time, even after you edit the log or stop the reminder. The card uses the activity’s Timeline color or Obsidian’s accent color when the activity has no assigned color. Every 15 minutes it expands into a square over one second, showing only the elapsed minutes, and returns to its compact size over two seconds. The activity title and large timer fade in and out as the window resizes. The animation follows the macOS Reduce Motion setting. Mobile saves the log without starting a reminder. The reminder applies no app restrictions and closes when Manager unloads. It uses the macOS helper included by the deployment script.
- Today’s **Log** heading shows the latest Timeline activity and a live elapsed-time counter in parentheses. Linked notes remain clickable, show their configured folder emoji, and use their Timeline color. The indicator updates when the Timeline changes and uses the same elapsed-time format as the macOS reminder.
- Use **Settings → Manager → Dashboard → Dashboard icons**, to choose and reorder header shortcuts. Use the up and down arrows to move enabled icons, then select **Save**. Infras is hidden there by default and remains available from the ribbon and Command Palette.
- Choose **Focus review** in Today’s Timeline or the Timeline tab to rank activities by time across a day, week, month, or year. Weeks start Monday. Review puts logged time, activity count, and days with tracked time above the ranking and any chart. Week and Month show daily bars, and Year shows monthly bars. Select a bar for its breakdown. The ranking includes each activity’s time and share of the period. The chart uses Timeline colors, with a neutral color for uncolored activities. Matching activity titles are combined across days, including the visible title of a wikilink. Time runs until the next same-day log or an earlier explicit end. Today’s final open activity is marked ongoing and counted through the current time. Historical open activities without a later log contribute no time, and imported calendar events are excluded.
- Use **Group by color** in the Timeline Summary or Focus Review to combine matching Timeline colors and sum their logged time. The switch leaves the existing note and activity rankings available when it is turned off.
- **Create a log** in the Timeline header focuses the **Log** composer for the selected date. The composer shows at least three lines and preserves multiline entries as line breaks in one Timeline item. A log with more than one line appears in a framed block sized to its text, up to the available width, whose top edge lines up with that entry's time. Chinese, Japanese, and Korean characters in Timeline text are slightly smaller than Latin text. Log captures a quick note directly in that date's monthly timeline. Type `[[` to search vault notes by name or path, use the arrow keys to select a suggestion, and press Enter or Tab to insert the wikilink.
- Use the history button in the Log composer to choose from frequently used saved Timeline logs. The compact picker ranks up to 100 entries by use across the Timeline archive and shows their usage count in a scrollable list. Entries use their Timeline color and configured folder emoji. Wikilinks display without brackets, while choosing one fills the composer with its original link syntax so it can be edited before saving.
- Send entries with Command+Enter (Control+Enter on Windows/Linux) or the send icon. Use the clock icon to record an earlier activity at one time. The default is the most recent completed half-hour (for example, at 14:34 it is 14:30). Use the −/+ controls to move the selected time by 15 minutes, choose a half-hour suggestion, or enter exact minutes. Select an earlier date to add an entry to that day.
- **Timeline** orders entries by their timestamp, newest first. It immediately reorders after a new entry or an edited timestamp.
- **Tasks** displays open tasks on the left and checked tasks on the right, with a subtle center divider, compact rows, and completion counts. Check or uncheck tasks directly; the dashboard saves the checkbox to the daily note and moves the task between columns without reloading the view. Multiple task changes save in order, so you can check several tasks without refreshing.
- Click the label or icon in the Tasks heading to open the corresponding Markdown section in the selected daily note with a collapsed cursor in editing mode. Add or edit tasks in the source note or use the Daily Note Planner.

The dashboard provides four tabs:

- **Today** - Log, interactive tasks, and timeline.
- **Timeline** opens at today and shows yesterday alongside it when space allows. Swipe horizontally with two fingers on a Mac trackpad to browse earlier days. Reaching the left edge loads more history. Use the arrows to move the view one day at a time, including into future dates. The current day is highlighted whenever visible.
- **Review** opens Journal history, with dated daily notes through today. Timeline sections are hidden in this view. Click a section title, such as Tasks or Trackers, to open that date’s source note at the matching heading.

Journal history loads ten notes at a time and remains read-only. Timeline reads saved activities and calendar snapshots without automatically fetching or saving new calendar events. Each start time matches its timeline dot. Entries without a configured color use the theme’s neutral dot color.

The Dashboard header’s **Open daily note** button always opens today’s note. If it does not exist, the Dashboard creates it in the configured Daily Notes folder with the configured date format and template, then opens it. Single-click a calendar date to select it. Double-click a date to open that date’s note, creating it from the template if needed. Date selection updates immediately, and the Timeline appears while task content loads. **Refresh** returns to today.

#### Task Planner

Use **Open manager panel** on a daily note to plan the next item for in-progress media.

The planner:

- Finds in-progress games, books, anime, and movies, including notes marked Playing, Reading, or Watching.
- Adds the next chapter to the daily Tasks section.
- Sorts planned items by media type: games, then books.
- Appends tasks to `## 📋 Tasks`.

#### Timeline

Timeline activity and calendar entries are recorded in each daily note’s `## ⏳ Timelines` section. On first startup after this change, Manager moves dated entries from the configured former archive (default `🍵 Mindsets/Timelines`) into matching daily notes, creating a note from the configured Daily Notes template when needed. After a successful move, the old monthly archive files and empty folder are removed. If the archive contains text outside dated sections, it is kept and Manager reports why it could not be removed.

- Dashboard action buttons use icons with descriptive tooltips. View tabs retain text labels and highlight the selected tab with a subtle background and accent color. Date selectors and note links retain their readable labels.
- If a trailing timeline block has missing closing markers, Log repairs unambiguous incomplete blocks before saving. Existing activities are retained. Save errors include the reason while preserving the draft.
- Click the timeline dot to edit an activity title or time. The editor groups the activity and start time into labeled sections, with clear Cancel and Save actions. Times use 24-hour HH:mm notation in the dashboard and Log. Apple Calendar snapshots remain managed by calendar refresh.
- Timeline edit windows provide −/+ 30-minute time controls and `[[` note suggestions. Logged entries also provide a delete action; other timeline sources remain read-only.
- Timeline entries display as compact, single-time activities. Existing Markdown ranges are preserved but shown at their starting time.
- The Timeline centers each duration label between the two consecutive timestamps it measures. All-day entries are excluded. Summary totals credit each gap to the activity at its start.
- Open **Summary** to see daily totals by linked note. The summary uses the primary note or the first resolvable attachment. Unlinked activities have their own row, and entries at the same time that point to different notes share an interval under **Simultaneous activities**.
- The Timeline view reserves space for complete `HH:mm` timestamps in every day column.
- The timeline line and dot use the activity's linked note color when available. Set the note's `color` to a CSS value such as `"#0088FF"`, or choose a color note with a valid `code` property. Quote hex values in YAML because `#` starts a comment. Note color changes update the open dashboard immediately. If the primary link has no color, the first attached note with a color supplies it.
- Under **Settings → Manager → Daily Dashboard → Folder colors**, set a color, an emoji, or both for a folder and its subfolders. Choose a **Colors folder** to get color note suggestions. Color notes use their `code` property, and you can also enter a CSS color directly. A note's own `color` takes precedence over the closest folder rule with a valid color. The Colors folder and rules are saved in the vault's local plugin settings. Refresh the dashboard after editing the rules.
- The closest folder rule with an emoji adds it to the start of Timeline note links whose filenames have no emoji. Clicking the emoji opens the same note as the link label.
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
3. Open the Dashboard's **More options** menu and select **Connect Apple Calendar**.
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

Open the dedicated workspace panel with **Library: Open panel** or the library ribbon icon.

The library supports:

- All items
- Games
- Books

The All view combines totals, completion statistics, game and book counts, and searchable cards. The category views provide status, origin, platform, creator, title, alias, and category-specific sorting and filters. Choose **Recent** to sort by note modification time, newest first, in Games or Books.

The compact dashboard-inspired layout uses small cover cards, dense responsive grids, and lightweight category and status tabs so more media is visible at once while retaining the existing card metadata and actions.

On phones, the Media Library shows two cards per row. Swipe the category and status rows to see more options. Search is always visible, and **Filters** opens sorting, grouping, and layout controls.

| Category | Note type | Card details |
| --- | --- | --- |
| Games | `[[🎮]]` or `type: game` | Platforms, playtime, last played, chapter progress, PSN state |
| Books | `[[📚]]` or `type: book` | Author, origin, chapter progress |
| Anime | `[[📺]]` or `type: anime` | Studio and episode progress |
| Movies | `[[🎬]]` or `type: movie` | Director, origin, and watched status |

- Click a card to open its note.
- Right-click or long-press a card for progress or schedule actions.
- Shift+F10 opens the same context menu from the keyboard.
- The default status filter is In progress. The All view groups in-progress items by media type: Games and Books.
- Completed items default to finished date, newest first, and are grouped by month in the grid. Choose **Recent** to sort by note modification time instead.
- Games provide Grid and Showcase views. Showcase displays completed games ordered by finished date, newest first.
- In the Games tab, **Library statistics** excludes DLC from game totals, platforms, origins, and playtime rankings. The **Most played** list includes every game with tracked playtime in a scrollable list.
- In the Games grid, choose **Group by platform** to see games under each platform listed on their note. Games with no platform appear under **Platform not set**.
- Use **Include DLC** on the Games page to show or hide notes marked `dlc: true`.
- In the Books grid, choose **Group by category** to group books by their `category` property. Books with several categories appear in each group. Books without a category appear under **Uncategorized**.
- Media cards show a small status dot at the top-right of the cover: green for in-progress items and purple for completed items. Game cards display a **DLC** label below the title for notes with `dlc: true`, alongside the version when provided. Store versions such as `1.10` as text to keep the trailing zero.
- Showcase uses covers in a carousel, with swipe, drag, keyboard, button, and slider controls. It automatically advances every five seconds, loops, and respects reduced-motion preferences.
- Refresh reloads the library. On the Games tab, open **Sync** and choose **Steam**, **PlayStation**, or **Nintendo Switch**. Nintendo Switch opens the play-history JSON import. Review matching note updates before applying them.
- Game cards and sync previews show total hours across PlayStation, Steam, and Nintendo. The preview uses the incoming hours for the platform being synced.
- Choose **Create note** for a game that has no matching note. Manager copies your game template into the configured Games folder and sets the filename and `title` from the game’s name. Sync again to apply play history. Set **Game note template** under **Vault folders**, or use **📇 Game.md** or **Game.md** in the configured Obsidian Templates folder.

Status conventions:

- `status: false` means Playing, Watching, or Reading.
- `status: true` means Completed.
- An unset status becomes On hold when progress exists, otherwise Not started.

### Schedule

Open **Scheduler** in the main Dashboard to see Games, Books, Anime, and Movies together on the same timeline. **Schedule: Open panel** opens this tab from the Command Palette. The standalone Games and Books dashboards also have a **Schedule** panel above their note lists. Schedules use the media folders configured under **Settings → Manager → Vault folders**. Weeks start on Sunday, and weekly dividers align with the Sunday date dots. Scroll left or right, use the arrows to move a week at a time, or jump with the date picker and **Today** button. A vertical line marks today when it is in view.

Schedule keeps your place when you collapse the panel or open a note and return to the dashboard.

Multi-day bars run from the start-date dot to the target-date dot. Finished bars end at the recorded completion date, and single-day plans occupy one date column. Game bars prefer the note’s banner and fall back to its cover. Book bars and the Add plan picker prefer the vertical cover and fall back to the horizontal banner. Schedule bars use full-bleed artwork with no blur, rolling from the top of the image to the bottom and back at a consistent pace. Use **Artwork roll speed** under **Settings → Manager → Scheduler** to adjust the speed, set it to 0 to stop movement, or reset it to 1.0×. The roll pauses on hover and is disabled when reduced motion is preferred, leaving the upper part of the image in view. Bars use the same folder color rules and per-note color overrides as the Timeline. When there’s no artwork, active bars use the Timeline color for the fill, while finished bars use it for the outline and take their neutral fill from the Obsidian theme. Click a bar to open its note or use its calendar button to edit the dates. Editing a finished bar updates the selected period in the note’s history.

Choose **Add plan** to browse and search in-progress notes from the current dashboard by title or alias. The picker uses compact portrait covers like the Daily Note Planner and shows notes with `status: false`. You can also choose **Manage schedule** from a media card’s menu. Select a start date and an optional target date, then save. The plan is stored in the selected note’s `start` and `target` properties. Completion dates and history are preserved when editing a plan.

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

Open **Settings → Manager** to configure the plugin. Use the search field to filter sections and settings by their labels or help text. Property rules, embedded-image rules, cover-image rules, folder colors, conversion rules, and external-service credentials each open on a separate page. Use **+** to add a rule and the top-left back arrow to return to Manager settings.

Open **Vault folders** to manage the game, book, anime, and movie folders shared by Library and Scheduler, the character notes folder, the game note template, Timeline folder colors, Mindsets folder visibility, and Organizer note and image destinations. Folder suggestions show the folders in your vault. Missing paths are flagged beside their controls. Choose a replacement folder or Markdown template from the same page, including an explicit Dev note template if Obsidian’s default is missing.

All vault-folder fields list matching folders as you type. Select a suggestion to store its vault-relative path, or type a new destination path where the feature supports creating folders.

Available settings include:

- Cover property and cover-image folder mappings
- Property, Question, and Noun organization rules
- Text-normalization conversion rules
- Timeline folder colors
- IGDB credentials, available from the **Catalog credentials** subpage
- Metadata match selection
- Game, book, anime, movie, and character folders, available from **Vault folders**
- PlayStation authentication and Steam API credentials, available from the **Game platform credentials** subpage
- Daily activity properties and step size

Plugin credentials and settings are stored in the vault-local `data.json` except for PlayStation and Steam secret references, which remain in Obsidian SecretStorage. Do not commit real vault paths, note content, credentials, API keys, or personal data.
