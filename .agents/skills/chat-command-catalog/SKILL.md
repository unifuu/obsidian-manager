---
name: chat-command-catalog
description: Add or modify Obsidian Manager built-in chatbot commands. Use when changing command phrases, responses, or command documentation; do not use for ordinary UI commands.
---

# Chat command catalog

- Handle deterministic commands before sending text to any language model.
- Keep command phrases and responses in English unless requirements explicitly say otherwise.
- A read-only command must not modify notes.
- A command that writes note data must use the same note-resolution, field-preservation, and explicit-confirmation guarantees as other AI-driven updates.
- Update the command reference, README, and focused tests whenever command behavior changes.
