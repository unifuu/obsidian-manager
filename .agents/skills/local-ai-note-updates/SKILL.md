---
name: local-ai-note-updates
description: Build or modify a future local-AI chat feature that proposes safe updates to Obsidian note fields. Use for chat parsing, title matching, model integration, or AI-driven note changes.
---

# Local AI note updates

- Keep inference local when the feature is configured for a local model. Do not add cloud APIs, keys, analytics, or note uploads without explicit approval.
- Handle deterministic and read-only commands before asking a model to interpret free text.
- Use a model only to produce a structured update proposal. Obsidian Manager must resolve local notes and perform writes itself.
- Show the exact target note, affected fields, and proposed values before any write. Require explicit user confirmation before applying it.
- If zero or multiple notes match, explain the ambiguity and do not write a note.
- Preserve pending candidates and proposed field values while resolving a follow-up choice.
- Keep chat prompts, commands, and responses in English unless the product requirements explicitly change.
- Test parsing and note matching without personal notes as fixtures.
