---
name: obsidian-manager-verification
description: Verify Obsidian Manager code, dependency, and build changes before handoff. Use after implementation changes, not for documentation-only edits.
---

# Obsidian Manager verification

- Run the narrowest relevant tests first.
- Run `npm run build` after TypeScript, dependency, stylesheet, manifest, or build-configuration changes.
- Report commands run and their results. If a required check cannot run, report the exact blocker rather than claiming success.
- Never use a real vault, generated `data.json`, or personal notes as a test fixture.
