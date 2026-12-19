# Obsidian Manager contributor guide

- Keep source code, documentation, UI text, and commit messages in English.
- Obsidian Manager is local-first. Never commit a real vault path, user name, note content, generated personal data, credentials, or API keys.
- Keep support for Obsidian desktop and mobile unless a change explicitly requires otherwise.
- Treat Markdown notes as the source of truth. Preserve unknown frontmatter and note-body text when updating a field.
- Treat `type: [[📚]]` as a general book note type, including literature, novels, nonfiction, and technical books.
- Keep features modular. `src/main.ts` coordinates lifecycle registration; feature behavior belongs in focused modules. Place feature source files in dedicated directories under `src/`, not alongside the entry point. Preserve persisted command IDs, view IDs, and settings keys during source-only refactors.
- Run `npm run build` after code, dependency, or build-configuration changes. Report any check that cannot run.

## Documentation and versioning

- For every meaningful fix, substantial behavior change, or new feature, update `docs/features.md` and `CHANGELOG.md` in the same task. Document the actual user-facing behavior in `docs/features.md` (development and source-structure details go in `docs/development.md`) and add an English entry under the current version in the changelog.
- Keep `README.md` minimal. Feature details go in `docs/features.md`; when adding features, update the docs, not the README. Only change `README.md` for installation, purpose, or the top-level feature list.
- Minor renames, cosmetic tweaks, and trivial logic changes do not require standalone documentation entries or version bumps unless they materially affect usage.
- For the first meaningful implementation task after the previous changes have been committed and pushed, increment the patch version by `0.0.1` in `manifest.json`, `package.json`, and `package-lock.json`, and create a matching section in `CHANGELOG.md`.
- For subsequent meaningful fixes or features before the next commit and push, keep the same pending version and append changelog entries to that version. Do not bump the version separately for each task.
- Check the working tree, committed version, and upstream status before deciding whether a new version is needed. Keep all three version files consistent and avoid bumping an already pending version.
- Update `AGENTS.md` when project-wide architecture or development rules change. When using a repository skill, update its `SKILL.md` only if the task reveals a necessary improvement to that skill's instructions or workflow.
- Documentation-only and instruction-only changes do not independently require a plugin version bump.

## Repository skills

- Use `$obsidian-note-updates` for note discovery, frontmatter parsing, or note writes.
- Run the `$obsidian-manager-verification` workflow after code, dependency, or build changes.
- Use `$local-ai-note-updates` for a future local-AI chat feature that proposes note updates.
- Use `$chat-command-catalog` when adding or changing chatbot commands.
