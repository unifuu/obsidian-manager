---
name: obsidian-note-updates
description: Safely read and update Obsidian Markdown notes for Obsidian Manager. Use for note discovery, frontmatter parsing, and note writes; do not use for unrelated plugin UI work.
---

# Obsidian note updates

- Treat vault Markdown files as the source of truth. Never add real vault paths, note exports, or personal note content to the repository.
- Scope discovery to the user-selected folder, active note, or explicit command target. Do not scan a whole vault without user intent.
- Preserve note bodies and all frontmatter fields unrelated to the requested update.
- Support scalar, list, wikilink, and Markdown-link field values where the feature accepts links. Normalize only for display; preserve the expected note-source format when writing.
- Add focused tests whenever parsing or writing behavior changes, including preservation of unrelated fields.
