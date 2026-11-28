# Obsidian Manager contributor guide

- Keep source code, documentation, UI text, and commit messages in English.
- Obsidian Manager is local-first. Never commit a real vault path, user name, note content, generated personal data, credentials, or API keys.
- Keep support for Obsidian desktop and mobile unless a change explicitly requires otherwise.
- Treat Markdown notes as the source of truth. Preserve unknown frontmatter and note-body text when updating a field.
- Treat `type: [[📚]]` as a general book note type, including literature, novels, nonfiction, and technical books.
- Keep features modular. `src/main.ts` coordinates lifecycle registration; feature behavior belongs in focused modules.
- Run `npm run build` after code, dependency, or build-configuration changes. Report any check that cannot run.
- For each commit containing one or more plugin fixes or feature changes, increment the patch version by `0.0.1` in `manifest.json`, `package.json`, and `package-lock.json`, and add an English entry to `CHANGELOG.md`.

## Repository skills

- Use `$obsidian-note-updates` for note discovery, frontmatter parsing, or note writes.
- Run the `$obsidian-manager-verification` workflow after code, dependency, or build changes.
- Use `$local-ai-note-updates` for a future local-AI chat feature that proposes note updates.
- Use `$chat-command-catalog` when adding or changing chatbot commands.
