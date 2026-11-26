import { App, Editor, Plugin, TFile } from "obsidian";
import { isDailyNote } from "./activity";

function formatTaskLine(line: string): string {
  const completed = line.match(/^(\s*[-*+]\s+\[[xX]\]\s+)(.*?)(\s*)$/);
  if (completed) {
    const text = completed[2];
    return /^~~[\s\S]*~~$/.test(text) ? line : `${completed[1]}~~${text}~~${completed[3]}`;
  }
  const active = line.match(/^(\s*[-*+]\s+\[ \]\s+)~~([\s\S]*?)~~(\s*)$/);
  return active ? `${active[1]}${active[2]}${active[3]}` : line;
}

function formatCompletedTasksInEditor(editor: Editor): void {
  for (let line = 0; line < editor.lineCount(); line += 1) {
    const current = editor.getLine(line);
    const formatted = formatTaskLine(current);
    if (formatted !== current) {
      editor.replaceRange(formatted, { line, ch: 0 }, { line, ch: current.length });
    }
  }
}

export function registerDailyTaskFormatting(plugin: Plugin, app: App): void {
  const writing = new Set<string>();
  const isDailyFile = (file: TFile): boolean => isDailyNote(app.metadataCache.getFileCache(file)?.frontmatter ?? {});

  plugin.registerEvent(app.workspace.on("editor-change", (editor, view) => {
    const file = view.file;
    if (!(file instanceof TFile) || file.extension !== "md" || writing.has(file.path) || !isDailyFile(file)) return;
    writing.add(file.path);
    try {
      formatCompletedTasksInEditor(editor);
    } finally {
      window.setTimeout(() => writing.delete(file.path), 0);
    }
  }));

  plugin.registerEvent(app.vault.on("modify", (file) => {
    if (!(file instanceof TFile) || file.extension !== "md" || writing.has(file.path) || !isDailyFile(file)) return;
    void (async () => {
      const content = await app.vault.read(file);
      const lineEnding = content.includes("\r\n") ? "\r\n" : "\n";
      const updated = content.split(/\r?\n/).map(formatTaskLine).join(lineEnding);
      if (updated === content) return;
      writing.add(file.path);
      try {
        await app.vault.modify(file, updated);
      } finally {
        writing.delete(file.path);
      }
    })();
  }));
}
