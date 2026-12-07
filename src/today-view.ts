import { Component, getFrontMatterInfo, ItemView, MarkdownRenderer, Notice, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import { ActivitySettings, isDailyNote } from "./activity";
import { HistoryTab, renderJournalHistory } from "./journal-history-view";
import { appendEntry, findSections, isoWeek, localDay, TodaySection } from "./today-model";

const VIEW_TYPE = "manager-today";
const sections: TodaySection[] = ["tasks", "trackers", "confessions"];
const labels = { tasks: "Tasks", trackers: "Trackers", confessions: "Confessions" };

class TodayView extends ItemView {
  private renderScope?: Component;
  private generation = 0;
  private draft = "";
  private task = false;
  private selectedDay?: Date;
  private tab: "Today" | HistoryTab = "Today";
  constructor(leaf: WorkspaceLeaf, private getActivitySettings: () => ActivitySettings) { super(leaf); }
  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Today"; }
  getIcon(): string { return "calendar-check"; }
  async onOpen(): Promise<void> { await this.refresh(); }
  async onClose(): Promise<void> { this.clear(); }
  private clear(): void {
    this.generation++;
    if (this.renderScope) this.removeChild(this.renderScope);
    this.renderScope = undefined;
  }

  async refresh(): Promise<void> {
    this.clear();
    const generation = this.generation;
    const scope = this.renderScope = this.addChild(new Component());
    this.contentEl.empty();
    this.contentEl.addClass("manager-today-view");
    const root = this.contentEl.createDiv({ cls: "manager-today-page" });
    const now = new Date();
    const selected = this.selectedDay ?? now;
    const day = localDay(selected);
    const isToday = day === localDay(now);
    const header = root.createDiv({ cls: "manager-today-header" });
    const title = header.createDiv();
    title.createEl("h1", { text: this.tab !== "Today" ? this.tab : isToday ? "Today" : selected.toLocaleDateString("en-US", { weekday: "long" }) });
    title.createDiv({ cls: "manager-today-muted", text: selected.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }) + "  ·  Week " + isoWeek(selected) });
    const actions = header.createDiv({ cls: "manager-today-actions" });
    const refresh = actions.createEl("button", { attr: { title: "Refresh", "aria-label": "Refresh" } });
    setIcon(refresh, "refresh-cw");
    refresh.onclick = () => void this.refresh();
    const nav = root.createDiv({ cls: "manager-today-tabs", attr: { role: "group", "aria-label": "Daily dashboard views" } });
    for (const name of ["Today", "Stream", "Review", "Clips", "Overview"] as const) {
      const button = nav.createEl("button", { text: name, cls: this.tab === name ? "is-active" : "", attr: { "aria-pressed": String(this.tab === name) } });
      button.onclick = () => {
        if (this.tab === name) return;
        this.tab = name;
        if (name === "Today") this.selectedDay = undefined;
        void this.refresh();
      };
    }
    if (this.tab !== "Today") {
      await renderJournalHistory(this.app, root, scope, this.tab, () => generation === this.generation, this.getActivitySettings());
      return;
    }
    if (!isToday) {
      const today = actions.createEl("button", { text: "Today" });
      today.onclick = () => { this.selectedDay = undefined; void this.refresh(); };
    }
    const calendar = root.createDiv({ cls: "manager-today-calendar" });
    const shift = (amount: number) => {
      const date = new Date(selected);
      date.setDate(date.getDate() + amount);
      this.selectedDay = date;
      void this.refresh();
    };
    const prev = calendar.createEl("button", { cls: "manager-today-calendar-arrow", attr: { "aria-label": "Previous week" } });
    setIcon(prev, "chevron-left");
    prev.onclick = () => shift(-7);
    const strip = calendar.createDiv({ cls: "manager-today-date-strip" });
    const monday = new Date(selected);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    for (let i = 0; i < 7; i++) {
      const date = new Date(monday);
      date.setDate(date.getDate() + i);
      const key = localDay(date);
      const button = strip.createEl("button", { cls: "manager-today-date" + (key === day ? " is-selected" : "") + (key === localDay(now) ? " is-today" : ""), attr: { "aria-label": date.toLocaleDateString("en-US", { dateStyle: "full" }), "aria-pressed": String(key === day) } });
      button.createSpan({ cls: "manager-today-date-number", text: String(date.getDate()) });
      button.createSpan({ cls: "manager-today-date-weekday", text: date.toLocaleDateString("en-US", { weekday: "short" }) });
      button.onclick = () => { this.selectedDay = key === localDay(now) ? undefined : date; void this.refresh(); };
    }
    const next = calendar.createEl("button", { cls: "manager-today-calendar-arrow", attr: { "aria-label": "Next week" } });
    setIcon(next, "chevron-right");
    next.onclick = () => shift(7);
    const files = this.app.vault.getMarkdownFiles().filter(file => file.basename === day && isDailyNote(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}));
    if (files.length !== 1) {
      root.createEl("p", { text: files.length ? "Multiple daily notes match this date. Open the intended note and resolve the duplicate date before using this dashboard." : "No daily note exists for this date. Create a note with type: [[🗓️]], then refresh." });
      return;
    }
    const file = files[0];
    const open = actions.createEl("button", { text: "Open note" });
    open.onclick = () => void this.app.workspace.getLeaf(true).openFile(file);
    if (isToday) {
    const composer = root.createDiv({ cls: "manager-today-composer" });
    composer.createEl("h2", { text: "Quick capture" });
    const input = composer.createEl("textarea", { attr: { placeholder: "Write a thought or a task…", "aria-label": "Quick capture" } });
    input.value = this.draft;
    input.oninput = () => { this.draft = input.value; };
    const controls = composer.createDiv({ cls: "manager-today-actions" });
    const choice = controls.createEl("select", { attr: { "aria-label": "Entry type" } });
    choice.createEl("option", { text: "Thought", value: "thought" });
    choice.createEl("option", { text: "Task", value: "task" });
    choice.value = this.task ? "task" : "thought";
    choice.onchange = () => { this.task = choice.value === "task"; };
    const save = controls.createEl("button", { text: "Add entry", cls: "mod-cta" });
    const submit = async () => {
      const text = input.value.trim();
      if (!text || save.disabled) return;
      if (localDay(new Date()) !== day) { new Notice("The date changed. Refresh Today before adding an entry."); return; }
      save.disabled = true;
      input.disabled = true;
      choice.disabled = true;
      const task = choice.value === "task";
      const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      try {
        await this.app.vault.process(file, source => {
          const newline = source.includes("\r\n") ? "\r\n" : "\n";
          const entry = (task ? "- [ ] " : "- " + time + " ") + text.split(/\r?\n/).join(newline + "  ");
          return appendEntry(source, getFrontMatterInfo(source).contentStart, task ? "tasks" : "confessions", entry);
        });
        this.draft = "";
        if (generation === this.generation) await this.refresh();
      } catch { new Notice("Could not save the entry. Your draft is preserved."); }
      finally { save.disabled = false; input.disabled = false; choice.disabled = false; }
    };
    save.onclick = () => void submit();
    input.onkeydown = event => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void submit(); } };

    }

    try {
      const source = await this.app.vault.cachedRead(file);
      if (generation !== this.generation) return;
      const found = findSections(source, getFrontMatterInfo(source).contentStart);
      const summary = root.createDiv({ cls: "manager-today-summary" });
      const taskSections = found.filter(item => item.kind === "tasks");
      const checklist = (this.app.metadataCache.getFileCache(file)?.listItems ?? []).filter(item =>
        item.task !== undefined && taskSections.some(part => item.position.start.offset >= part.start && item.position.start.offset < part.end));
      const pending = checklist.filter(item => item.task === " ").length;
      summary.createSpan({ cls: "manager-today-summary-title", text: isToday ? "Your day at a glance" : "Day at a glance" });
      const pill = summary.createSpan({ cls: "manager-today-pill" });
      setIcon(pill.createSpan(), "list-todo");
      pill.createSpan({ text: pending + " open " + (pending === 1 ? "task" : "tasks") });
      const donePill = summary.createSpan({ cls: "manager-today-pill" });
      setIcon(donePill.createSpan(), "check-circle");
      donePill.createSpan({ text: (checklist.length - pending) + " completed" });
      root.insertBefore(summary, root.querySelector(".manager-today-composer"));
      for (const kind of sections) {
        const section = root.createEl("section", { cls: "manager-today-section manager-today-section-" + kind });
        const heading = section.createDiv({ cls: "manager-today-section-header" });
        const headingTitle = heading.createEl("h2");
        setIcon(headingTitle.createSpan(), { tasks: "list-todo", trackers: "activity", confessions: "notebook-pen" }[kind]);
        headingTitle.createSpan({ text: labels[kind] });
        const matches = found.filter(item => item.kind === kind);
        if (!matches.length) {
          section.createDiv({ cls: "manager-today-muted", text: "No matching section in today's note." });
          continue;
        }
        for (const match of matches) {
          const panel = section.createDiv({ cls: "manager-today-panel" });
          const body = panel.createDiv({ cls: "markdown-rendered" });
          await MarkdownRenderer.render(this.app, match.body, body, file.path, scope);
          if (generation !== this.generation) return;
          body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(box => { box.disabled = true; });
          body.onclick = event => {
            const link = (event.target instanceof Element ? event.target : null)?.closest("a.internal-link");
            const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
            if (path) { event.preventDefault(); event.stopPropagation(); void this.app.workspace.openLinkText(path, file.path, true); }
          };
          const edit = panel.createEl("button", { text: "Edit section", cls: "manager-today-edit" });
          edit.onclick = () => {
            edit.disabled = true;
            const editor = panel.createEl("textarea", { attr: { "aria-label": "Edit " + labels[kind] } });
            editor.value = match.body;
            body.hide();
            const bar = panel.createDiv({ cls: "manager-today-actions" });
            const cancel = bar.createEl("button", { text: "Cancel" });
            cancel.onclick = () => { editor.remove(); bar.remove(); body.show(); edit.disabled = false; };
            const done = bar.createEl("button", { text: "Save", cls: "mod-cta" });
            done.onclick = async () => {
              done.disabled = true;
              try {
                await this.app.vault.process(file, current => {
                  if (current !== source) throw new Error("Note has changed");
                  const newline = current.includes("\r\n") ? "\r\n" : "\n";
                  const value = editor.value.replace(/\r?\n/g, newline);
                  const replacement = value && !value.endsWith(newline) ? value + newline : value;
                  return current.slice(0, match.start) + replacement + current.slice(match.end);
                });
                if (generation === this.generation) await this.refresh();
              } catch { new Notice("Could not save. The note may have changed; copy your edits before refreshing."); }
              finally { done.disabled = false; }
            };
            editor.focus();
          };
        }
      }
    } catch { if (generation === this.generation) root.createEl("p", { text: "Could not read the selected note." }); }
  }
}

export function registerTodayView(plugin: Plugin, getActivitySettings: () => ActivitySettings): void {
  plugin.registerView(VIEW_TYPE, leaf => new TodayView(leaf, getActivitySettings));
  const open = async () => {
    const existing = plugin.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? plugin.app.workspace.getLeaf(true);
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    else if (leaf.view instanceof TodayView) await leaf.view.refresh();
    await plugin.app.workspace.revealLeaf(leaf);
  };
  plugin.addRibbonIcon("calendar-check", "Open Today dashboard", () => void open());
  plugin.addCommand({ id: "open-today", name: "Open Today dashboard", callback: () => void open() });
}
