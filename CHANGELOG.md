# Changelog

All notable changes to Obsidian Manager are documented in this file.

## 0.1.31

- Added an optional **Group by color** view to the Daily Timeline Summary and Focus Review. Matching Timeline colors are combined with their logged time totals, while the existing activity and note views remain available.
- Added **Recent** sorting to the Games and Books library views, ordered by note modification time.
- Excluded DLC from Games library statistics and made the full Most Played ranking scrollable.
- Added a Characters dashboard for Markdown notes in the configured Character notes folder, with cover thumbnails, aliases, series filters, search, and note links.
- Kept linked-character chips blue at rest and displayed numeric character ratings in heart chips.
- Displayed character aliases without parentheses, placed rating chips before series chips, consolidated the list into two rows, and added highest-rating sorting.

## 0.1.30

- Show today’s current Timeline activity and a live count-up in the Dashboard Log heading.
- Show the current activity’s Timeline color, folder emoji, and clickable note links, and wrap the elapsed time in parentheses.

## 0.1.29

- Fixed a crash when opening or restoring Devs and Podcasts dashboards where `getViewType()` ran during `super(leaf)` before `this.options` was assigned.
- Restore stale Devs and Podcasts tabs when they become active, including tabs Obsidian deferred at startup.
- Added a Series filter to Games and collapsible sidebar sections with five initial choices across note dashboards.

- Removed media dashboard ellipsis buttons and kept note actions in the context menu.

- Register Devs and Podcasts before settings load and recover stale dashboard tabs during workspace restoration.

- Save per-dashboard alias visibility in Manager settings and place plain media status labels alongside metadata chips.

- Use series instead of categories in the Anime and Movies dashboard filters and chips.

- Added remembered alias visibility to note dashboards and separated single-line titles, aliases, and metadata chips.

- Added a Devs-style Podcasts dashboard and Games-style Anime and Movies dashboards, with optional Dashboard shortcuts.

- Made movie completion close its active schedule plan, aligned Daily Planner status matching with Library, and made Metadata Filler recognize plain media types and fall back to the filename.

- Hide Timeline sections in Dashboard Review.

- Restored Anime and Movies in Library, Scheduler, Daily Planner, Metadata Filler, Progress Tracker, and Manager settings.

- Added a compact Log composer picker for frequently used saved Timeline entries, ranked by past use. It displays wikilinks without brackets while inserting the original link syntax.
- Styled frequent-log picker entries with their Timeline colors and configured folder emoji.
- Tightened spacing in the frequent-log picker and expanded its scrollable results beyond ten entries.
- Sized multiline Timeline log frames to their text while keeping them within the available width.
- Store Timeline and calendar records in each daily note’s `⏳ Timelines` section. Move dated records from the prior monthly archive on startup and remove the old folder after a successful move.
- Reopen the Timeline Reminder from the latest saved log, using its current title and start time even after stopping the window.

## 0.1.28

- Restored Traditional Chinese alias filling for games and books, with Hong Kong titles preferred and a toggle under Metadata filling.

- Let long Games and Books titles wrap to two lines above a single row of metadata chips.

- Show the first alias beside Games and Books titles, with a menu for additional aliases and one line of metadata chips.

- Added a DLC filter to the Games dashboard.

- Color media metadata chips by type and use Mindsets-style status indicators in Games and Books.

- Show author chips in book rows, and place plain origin flags before titles in Games and Books.

- Show studio, tracked playtime, and DLC as chips in game rows.

- Show cover thumbnails in Games and Books dashboard rows.

- Sorted Games platform and origin filters by descending note count.

- Moved dashboard configuration into Manager settings, including Dashboard icons, Mindsets folders, and Scheduler artwork speed.

- Improved Dashboard date switching with immediate selection feedback and progressive Timeline rendering while task content loads.
- Dashboard’s Open daily note button always opens today’s note, and double-clicking a calendar date opens that date’s note.
- Queued Dashboard task checkbox updates in order so consecutive task checks save without refreshing.
- Dashboard’s Open daily note shortcut creates a missing note using the configured Daily Notes folder, date format, and template, then opens it.
- The Add plan picker now uses compact portrait covers, with the horizontal banner only as a fallback.
- Book and game bars in the Scheduler now use full-bleed artwork with no blur, rolling from the top of the image to the bottom and back at a consistent pace. Each bar's duration is calculated from the image's actual rendered height, and the roll pauses on hover or when reduced motion is preferred.
- Removed hover tooltip pop-outs from non-button Manager elements while keeping button tooltips available.

## 0.1.27

- Redesigned Scheduler artwork to use banners with cover fallbacks.
- Added landscape game banners to Metadata Filler using IGDB artwork or screenshots.
- Redesigned Timeline Focus review with clearer period controls, summary metrics, stacked charts, and activity rankings.
- Made the count-up reminder open automatically from today’s latest Timeline log at startup and added a timer shortcut to reopen it.
- Added a stacked time breakdown to Focus review using Timeline colors.
- Smoothed the count-up reminder’s resize and timer transitions.
- Added Focus review to Timeline with day, week, month, and year activity rankings. Dashboard Review opens Journal history and includes today.
- Redesigned Infras with pinned resources, Bases and Templates previews, and folder tabs.
- Added collapsible Platforms and Origins filters in the Games sidebar.
- Added separate Books and Games dashboards, with category or platform filters, aliases, and progress, schedule, and metadata actions.
- Added a Dashboard menu to show, hide, and reorder header icons. Infras is hidden by default.
- Added an Infras dashboard with folder browsing, search, and a configurable root that follows renames and moves.
- Added clickable Mindsets tags and missing-path warnings with folder and template replacement pickers.
- Added a compact macOS count-up reminder that starts automatically after saving a Dashboard Timeline log.
- Restored the Dashboard and other Manager view names in the ribbon menu.
- Centralized folder settings under Vault folders and recognized emoji-prefixed Dev and Game templates.
- Limited Mindsets status controls to Active and Done, with a checkmark for Done.
- Restored folder-based Timeline emoji, folder colors, and their settings page.
- Added a Mindsets dashboard with folder browsing, search, status filters and updates, and note creation.
- Added dashboard controls to choose which Mindsets folders are shown and available for note creation.
- Emphasized tags and removed the note type from Mindsets note rows.
- Replaced the Mindsets folder sidebar with top tabs with icons and names, added an All tab and a status filter, enabled two-way note links through the `related` property.
- Redesigned the Timeline entry editor with labeled activity and time sections, clearer time controls, and text action buttons.
- Renamed the Today view to Dashboard, added compact Media Library and Devs header buttons, and added scheduling in the main Dashboard and standalone Games and Books dashboards.
- Framed multiline Timeline logs so an entry with more than one line appears as a single block.
- Aligned each multiline frame's top edge with its timestamp and reduced the size of Chinese, Japanese, and Korean text.
- Removed automatic `aliases` property filling and the Traditional Chinese aliases setting. Existing aliases remain unchanged.
- Removed Anime and Movies from Metadata Filler, Progress Tracker, Library, Daily Note Planner, Scheduler, and Schedule settings. Removed the bundled Anime attachment rule.
- Displayed aliases beneath Devs note titles automatically and removed the Aliases toggle and alias search.

## 0.1.26

- Prefilled the timeline edit field with the entry text and removed the separate Link note control from the editor.
- Expanded the Daily Log composer to at least three lines and preserved multiline Log entries as line breaks in Timeline.
- Removed the Timeline folder-color and folder-emoji settings. Timeline links no longer receive folder-based emoji, while note-level colors remain supported.
- Removed the Trackers panel from the Today dashboard. Tracker content remains in daily notes and historical Review.
- Fixed book progress to match checklist states and the displayed chapter title by chapter number, including checklists with skipped numbers.
- Rendered inline Markdown in the current book chapter label and recognized chapter checklist headings with leading or trailing emoji.
- Added a status-only reset action for movie notes in the progress tracker.
- Removed expense logging from the Daily Planner. Saving a plan only adds the selected media tasks.
- Matched Timeline start times to their dots, including the neutral color for entries without a configured color.
- Added a Devs note tree using the parent property. Drag a note to set its parent, or click two notes’ link buttons to relate them in both directions.
- Removed the Notes tooltip from the Devs results.
- Added an Undo button for the last parent, category, or related-link edit made in Devs.
- Added collapsible branches and vertical indent guides to the Devs note tree.
- Hid redundant related connectors between parents and their children and extended the tree guides beneath parent aliases.
- Added a clear-search button and comma-separated alternatives to Devs search.
- Added a saved Aliases toggle to the Devs dashboard header.
- Added template-based creation when opening an unresolved note link from a Devs note.
- Added unique timestamp filenames for organized root images and moved unmatched images into Assets.

## 0.1.25

- Matched the Devs dashboard to the Daily dashboard with uniform category icons, a compact note list, and direct note opening.
- Replaced the Devs property editor with a note context menu action that moves notes between categories without moving their files.
- Added category pills in All notes and drag-and-drop category assignment that preserves existing categories.
- Added note-to-note drops that link the dragged note in the destination note's related property.
- Added right-side connectors between related Devs notes on hover or keyboard focus.
- Added a link icon to pin the connectors for a Devs note while browsing the list.
- Displayed aliases in Devs rows and added A–Z and Recent sorting.
- Kept the standard pointer on Devs note rows until dragging starts.
- Fixed Nintendo imports accepting impossible or loosely formatted last-played dates.
- Added Nintendo JSON file selection and clearer recovery for unmatched games: create missing notes or link title variations directly to an existing note without a Nintendo-specific ID property.
- Added searchable Nintendo note linking with cover thumbnails and remembered links in plugin settings.
- Replaced colons with ` - ` in filenames created from game titles.
- Added an **Include DLC** toggle to the Games page.
- Moved cover status marks to the top-right and simplified states to small dots, using green for in-progress and purple for completed.
- Replaced the Today dashboard's Trackers section with collapsed Gratitude and Confessions panels using heart and cross icons.
- Matched the Confessions icon to the daily note's Christian cross and framed both collapsible sections like Tasks.
- Reduced Gratitude and Confessions heading sizes and added collapsed/expanded markers.
- Restored the Today dashboard's Trackers panel in place of Gratitude and Confessions.

## 0.1.24

- Added a Devs dashboard with a ribbon shortcut, category cards, compact filters, search, and note creation. Select a note to move it, link it, or edit its metadata.

- PlayStation sync writes `psn_playtime`, `psn_last_played`, and `psn_synced`. The Media Library still reads legacy PlayStation fields.

- Added combined platform hours and template-based game note creation to sync previews.

- Added cover artwork and Copy ID to the Steam sync preview. Steam App IDs entered as numbers can now match notes with different titles.

- Added a platform sync menu to the Games tab and made Refresh reload the library.

- Simplified Media Library cover badges and moved the DLC label beside the version below the title.

## 0.1.23

- Added optional folder emoji to Timeline links and removed numbered labels from the folder rules settings.
- Changed the Today dashboard's date arrows to move one day at a time.
- Replaced the Timeline header's Apple Calendar controls with a Create a log button and moved the calendar controls to the Today dashboard's More options menu.
- Added clickable, underlined emoji prefixes to internal note links in Reading view and Live Preview using the destination note’s `emoji` property.
- Added daily Timeline durations centered between consecutive timestamps and a summary by linked note.
- Simplified the mobile Media Library with two-column cards, swipeable tabs, and collapsible filters.
- Limited refresh-triggered PlayStation sync to the Media Library’s Games tab.
- Added a Games by origin ranking to Media Library statistics.
- Preserved the Schedule timeline position when returning from an open note.
- Added a Group by category option to the Media Library’s Books grid.

## 0.1.22

- Fixed the Traditional Chinese alias for Ghost of Tsushima: Director’s Cut and made game title lookup tolerate punctuation variations.
- Added DLC cover badges and abbreviated version labels to Media Library game cards.
- Added a Group by platform option to the Media Library’s Games grid.
- Added PlayStation artwork, selectable text, and a Copy ID button to the sync preview.
- Changed the Daily Dashboard Log time buttons to 15-minute steps.
- Restored the Daily Planner expense and add-amount controls for the daily note’s `expense` property.
- Made the Schedule modal add missing schedule properties, place dates after status, and keep history last.
- Limited the Manage Schedule picker to in-progress media and added a cover grid.
- Simplified the Daily Dashboard header to a refresh button that returns to today and a button that opens the selected date’s daily note.
- Opened the Daily Dashboard Timeline at today and added horizontal trackpad scrolling that loads earlier days at the left edge.
- Made Sunday the start of the week in Schedule and aligned weekly dividers with the Sunday date dots.
- Applied Timeline folder colors and per-note color overrides to active Schedule bar backgrounds and finished bar outlines.

## 0.1.21

- Added covers and date editing for finished Schedule bars, and aligned the date divider across the lane icons.

- Added a searchable media picker to Schedule and a Media Library card action for editing an item’s start and target dates.
- Moved Schedule into its own workspace tab, accessible from the Media Library header and command palette.
- Added a horizontally scrollable weekly timeline with date dots, a vertical Today line, and duration bars for planned and completed items.
- Aligned multi-day Schedule bars with their start and end date dots.
- Fixed PlayStation sync matching for notes named `Spider-Man Remastered` when PSN play history lists `Marvel’s Spider-Man Remastered`.

## 0.1.20

- Redesigned the Media Library with a compact Daily dashboard-inspired layout, denser responsive cover grids, and smaller cards that keep media details available.
- Allowed games without chapter data to open the progress panel, including status suspension, and restored support for manual chapter totals.
- Routed root-level Dev notes with `type: [[💻]]` or `type: dev` into `💻 Devs` before question and noun fallbacks.
- Moved embedded-image organizer routes into `config/organizer-rules.json`, where each vault configures its own source and destination folders.
- Added a Daily Dashboard setting for the timeline folder, so renamed vault folders remain readable and writable.
- Added deletion for logged timeline entries, half-hour edit controls, and wikilink suggestions in the timeline edit window.
- Added optional related-note links in the timeline editor. Log supports inline wikilinks.
- Let timeline entries inherit the first valid color from their attached notes when the primary activity link has no color.
- Added configurable timeline colors for linked notes by folder, with subfolder inheritance and per-note overrides.
- Moved repeatable settings rules into separate pages with an add button and a top-left back arrow.
- Added a vault-local Colors folder setting and searchable folder and color-note suggestions. Unrelated settings saves preserve saved timeline color settings.
- Moved the Media Library's game, movie, anime, and book folder controls into a Media folders subpage while retaining their existing saved values.
- Added a vault-folder picker to every folder-path setting, including media folders, timeline storage, organizer rules, and root-note destinations.
- Made the Media Library refresh button fetch current PlayStation play data on supported desktop versions, while retaining the review step before any note updates.
- Added Steam game synchronization with SecretStorage-protected API keys and a local Nintendo Switch play-history JSON import. Both preserve other platform playtime and require review before changing existing notes.
- Moved catalog API credentials and PlayStation or Steam authentication controls into dedicated settings subpages.
- Fixed clipped timestamps in the Yesterday and Tomorrow columns of the three-day Timeline view.
- Added a search field to Manager settings that filters matching sections, controls, and help text.

## 0.1.19

- Merged Overview into Review and removed the separate Overview tab; Review date rails now show full weekday names.
- Made Review section titles open the matching heading in that date's source note.
- Added accessible −/+ controls that move its selected time by 30 minutes.
- Renamed the Stream tab to Timeline and aligned Review weekday labels to the right of the date rail.
- Removed end-time and duration controls from Log and the timeline. Entries now use one timestamp; existing Markdown ranges are preserved and displayed at their starting time.
- Added live Colors-note resolution for linked-note timeline rules and dots, including list-property choices on both duration and single-time entries.
- Stopped daily task checkbox changes from creating or removing timeline entries; Log is now the only automatic timeline capture.
- Fixed dashboard timeline ordering to show every timestamp, including duration endpoints, newest first after entries are added or edited.
- Restored click navigation on the Tasks and Trackers heading labels in Today and placed the cursor at the destination without selecting the heading text.
- Added a date rail, framed note sections, and monochrome section icons to Review.
- Replaced Stream with a rolling three-day timeline comparison, with one-day navigation, current-day highlighting, and shared timeline rendering and editing; removed the Clips tab.
- Render timeline activity wikilinks as clickable note links without visible brackets, preserving their original Markdown for editing.
- Reuse already-open Markdown note tabs when clicking or double-clicking in the File Explorer, including when a pinned dashboard is active.
- Filter unrelated fuzzy suggestions when direct title matches exist, ranking matching Jotting and native wikilink suggestions by recent opens and modification time without separate prefix/substring tiers; refine cover size and alignment across native suggestion layouts.
- Fixed Jotting saves when the monthly timeline has missing trailing closing markers; retain existing entries and show specific save errors.
- Converted dashboard actions to icon buttons with tooltips, while keeping text tabs with a highlighted selected state.
- Added timeline dot editing for activity titles and single times, with consistent 24-hour time display and entry.
- Replaced the Jotting live clock with optional backdated single-time entries, half-hour defaults, exact-minute entry, and support for recording activities on earlier dates.
- Added cover thumbnails to dashboard Jotting and native wikilink suggestions, using the configured cover property.
- Reorganized source files into feature-specific modules and renamed the Game Library source folder to Media Library. Preserved existing workspace view IDs, commands, settings, and note behavior.

## 0.1.18

- Added a Markdown-backed daily timeline with timestamped Jotting entries, task checkbox activity, and live updates when monthly notes are edited.
- Added one-time migration of legacy JSONL activity logs, with monthly Markdown as the authoritative source.
- Restricted automatic logging to existing task checkbox transitions under `## 📋 Tasks`; unchecking removes the latest matching check entry.
- Deferred note-editor activity logging until editing is finished and recorded dashboard checkbox changes on save.
- Redesigned the Today dashboard with compact monochrome headings, a weekly calendar strip, a smaller Jotting composer, a live clock, a send icon, and wikilink autocomplete.
- Added side-by-side open and checked task columns with subtle dividers, strikethrough styling, live counts, and in-place checkbox updates that preserve scroll position.
- Restored the framed Trackers section and added clickable Tasks and Trackers headings that open their source Markdown sections.
- Added a native macOS Apple Calendar helper for reading schedule events into the timeline, with connection controls and Markdown persistence.
- Updated the production build and deployment script to include the Calendar helper on macOS.

## 0.1.17

- Moved media progress and movie completion actions into card context menus, with click-to-open behavior and mobile long-press support.
- Added status-specific sorting and monthly completion groups in the Media Library, newest finish dates first.
- Sorted the All media view by media type by default and moved origin flags beside the media type on cards.
- Added a scrolling Journals view and a Today dashboard with quick capture, date navigation, and editable daily note sections.
- Added Stream, Review, Clips, and Overview tabs for browsing journal history and activity summaries.

## 0.1.16

- Styled Media Library card titles as accent-colored text without a button background.
- Refined the Media Library with a library icon, an in-progress default filter, and hidden empty playtime labels.
- Added an All media overview with combined statistics and cards, and ordered tabs as All, Game, Books, Anime, and Movies.
- Expanded the Game Library into a unified Media Library with Movies, Anime, and Books, category-specific filters and statistics, and note-backed movie completion and episode or chapter progress.

## 0.1.15

- Added a note-backed Game Library workspace panel with cover cards, search, filters, sorting, statistics, progress tracking, and PlayStation sync access.
- Added desktop PlayStation game library synchronization with local secret references, conservative note matching, and a selectable update preview for playtime and last-played dates.
- Fixed Dev embedded-image organization for the `💻 Devs` folder.

## 0.1.14

- Added in-progress movies to Daily Note Planner after anime entries.
- Updated built-in vault paths for the `☁️ Infras` folder name.
- Used only the primary work-origin country when filling book metadata.
- Mapped Russian Empire book origins to the existing Russia country note.
- Normalized Soviet Union movie origins to Russia.
- Stopped Book Metadata Filler from populating ISBN fields.

## 0.1.13

- Preferred Wikidata work-level countries when filling book origins.
- Added Open Library chapter refresh for book progress tracking.
- Added cover thumbnails to metadata search results.
- Added book-result cover fallbacks plus English-edition prioritization and publisher details.
- Added Wikidata Traditional Chinese aliases for books when the alias setting is enabled.
- Retrieved and ranked main games above update-content records in IGDB metadata search results.
- Limited image organization to image files stored directly in the vault root.
- Redesigned settings into a single, sectioned native Obsidian settings page.

## 0.1.12

- Added the next chapter or episode number to daily planned progress tasks.
- Added configurable, file-backed character conversion rules with built-in protection for Japanese long-vowel marks inside Japanese words.
- Routed images embedded in notes under Mindset, Clips, Devs, Games, Animes, Journals, and Books to their matching `☁️ Infra/Assets` subfolders during vault organization.
- Added TMDB movie metadata filling for notes with `type: [[🎬]]`.
- Preferred authors' current Wikidata citizenship when filling book origins.
- Preferred Hong Kong Traditional Chinese movie titles when available from TMDB.
- Added TMDB director metadata for movie notes.
- Filled game and movie series only when matching existing notes in `☁️ Infra/Options/Series`.
- Ignored expired structured Wikidata citizenship claims when filling book origins.
- Linked book origins to existing flag-prefixed country notes.

## 0.1.11

- Renamed the ribbon action to “Open progress tracker” and limited progress tracking and daily planning to games and books.
- Updated daily planned tasks to append inside the `## 📋 Tasks` section.
- Added Organizer cleanup for unused property history and matching Base configuration.
- Routed root notes ending in `?` to `🍵 Mindset/Topics` with the `💬 Topic` template.
- Improved game metadata with Hong Kong-first Traditional Chinese aliases and country-note creation for developer origins.
- Added ISBN-13 filling for books through Google Books and Open Library.
- Reorganized settings into compact submenus and renamed the plugin display name to “Manager”.

## 0.1.10

- Updated progress tracking and daily planning for three status states: finished, in progress, and suspended.
- Added a monochrome Suspend control to the progress dialog and allowed chapterless notes to manage their status.

## 0.1.9

- Redesigned the daily progress planner with selectable cover grids, optional progress badges, and responsive scrolling.
- Added one context-aware ribbon action that opens daily planning or game, book, and anime progress tracking for the active note.
- Removed daily get-up-time entry from the planner and improved the expense input on mobile layouts.

## 0.1.8

- Fixed cover previews appearing at the top-left after opening a linked note from a daily note.
- Added a multi-select daily progress planner for active games, books, and anime. It uses cover cards, preserves type order, and appends selected next-unit tasks to `📋 Tasks`.
- Removed the built-in Gaming and Developing time inputs and Settings section; daily logging now records expenses only.
- Renamed the daily-note command and ribbon tooltip to “Plan and log daily progress”.
- Restored support for `author` related-note organizer mappings.

## 0.1.5

- Fixed cover previews remaining visible after following an internal link from a daily note.
- Fixed detached cover previews appearing in the top-left corner after navigating through an internal link.
- Expanded `type: [[📚]]` metadata filling and progress-tracking documentation to cover all books, including literature and novels.

## 0.1.4

- Removed the built-in author organizer rule.
- Removed the built-in `📚` Studying activity from daily activity tracking.
- Added Google Books metadata filling for technical-book notes with `type: [[📚]]`, including author origin and cover metadata.
- Added an Open Library fallback for technical-book metadata when Google Books is unavailable or rate-limited.
- Added book progress tracking with `chapters`, `progress`, and optional `## Chapters` checklists.

## 0.1.3

- Added public, editable organizer defaults for studio, series, and origin reference notes.
- Added configurable routing for root-level question notes whose filenames end in `?`.

## 0.1.2

- Added automatic `~~text~~` strikethrough formatting when a task is checked in a daily note, and removes the markers when it is unchecked.
- Preserved the active editor cursor and viewport while applying daily-note task formatting.

## 0.1.1

- Added anime metadata filling with AniList and Bangumi cover and Traditional Chinese title support.
- Added anime progress tracking, English episode-title refresh, and MyAnimeList fallback retrieval.
- Added automatic strikethrough formatting for completed tasks in daily notes.

## 0.1.0

- Initial release.
