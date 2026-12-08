import { attachJottingLinks } from "./jotting-links";
import { monthlyPath } from "./timeline-notes";
import { renderDailyTimeline } from "./daily-timeline";
import { NoteTimeline } from "./note-timeline";
import { AppleSchedule } from "./calendar-timeline";
import { Component, getFrontMatterInfo, ItemView, MarkdownRenderer, Notice, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import { ActivitySettings, isDailyNote } from "./activity";
import { HistoryTab, renderJournalHistory } from "./journal-history-view";
import { findSections, isoWeek, localDay, taskLines } from "./today-model";

const VIEW_TYPE = "manager-today";

class TodayView extends ItemView {
  private renderScope?: Component;
  private generation = 0;
  private draft = "";
  private sending = false;
  private selectedDay?: Date;
  private tab: "Today" | HistoryTab = "Today";
  constructor(leaf: WorkspaceLeaf, private getActivitySettings: () => ActivitySettings, private notes: NoteTimeline, private calendar: AppleSchedule) { super(leaf); }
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
    const title = header.createDiv({ cls: "manager-today-title" });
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
    const timeline = root.createDiv();
    renderDailyTimeline(this.app, timeline, scope, selected, this.notes, this.calendar);
    if (isToday) {
      const composer = root.createDiv({ cls: "manager-today-composer" });
      const captureHeader = composer.createDiv({ cls: "manager-today-section-header" });
      const jottingTitle = captureHeader.createEl("h2", { cls: "manager-dashboard-heading" });
      setIcon(jottingTitle.createSpan({ cls: "manager-dashboard-heading-icon" }), "notebook-pen");
      jottingTitle.createSpan({ text: "Jotting" });
      const captureBox = composer.createDiv({ cls: "manager-today-capture-box" });
      const input = captureBox.createEl("textarea", { attr: { rows: "1", placeholder: "Write something…", "aria-label": "Jotting" } });
      input.value = this.draft;
      input.oninput = () => { this.draft = input.value; };
      const closeSuggestions = attachJottingLinks(this.app, scope, input, captureBox, monthlyPath(day));
      const controls = captureBox.createDiv({ cls: "manager-today-actions" });
      const clock = controls.createSpan({ cls: "manager-jotting-clock", attr: { "aria-label": "Current time (minutes and seconds)" } });
      const updateClock = () => {
        const now = new Date();
        clock.setText([now.getMinutes(), now.getSeconds()].map(value => String(value).padStart(2, "0")).join(":"));
      };
      updateClock();
      scope.registerInterval(window.setInterval(updateClock, 1000));
      const save = controls.createEl("button", { attr: { title: "Send", "aria-label": "Send" } });
      setIcon(save, "send");
      const submit = async () => {
        const text = input.value.trim();
        if (!text || this.sending) return;
        if (localDay(new Date()) !== day) { new Notice("The date changed. Refresh Today before adding an entry."); return; }
        closeSuggestions();
        this.sending = true;
        save.disabled = true;
        input.disabled = true;
        try {
          await this.notes.jot(text);
          if (this.draft === input.value) this.draft = "";
          if (generation === this.generation) {
            input.value = "";
            input.disabled = false;
            input.focus();
          }
        } catch { new Notice("Could not save the entry. Your draft is preserved."); }
        finally { this.sending = false; save.disabled = false; input.disabled = false; }
      };
      save.onclick = () => void submit();
      input.onkeydown = event => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing) {
          event.preventDefault();
          void submit();
        }
      };
    }
    const files = this.app.vault.getMarkdownFiles().filter(file => file.basename === day && isDailyNote(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}));
    if (files.length !== 1) {
      root.createEl("p", { text: files.length ? "Multiple daily notes match this date. Open the intended note and resolve the duplicate date before using this dashboard." : "No daily note exists for this date. Create a note with type: [[🗓️]], then refresh." });
      root.appendChild(timeline);
      return;
    }
    const file = files[0];
    const open = actions.createEl("button", { text: "Open note" });
    open.onclick = () => void this.app.workspace.getLeaf(true).openFile(file);

    try {
      let source = await this.app.vault.read(file);
      if (generation !== this.generation) return;
      const found = findSections(source, getFrontMatterInfo(source).contentStart);
      const taskSections = found.filter(item => item.kind === "tasks");
      const checklist = taskSections.flatMap(part => taskLines(part.body, part.start));

      const section = root.createEl("section", { cls: "manager-today-section manager-today-section-tasks" });
      const heading = section.createDiv({ cls: "manager-today-section-header" });
      const tasksTitle = heading.createEl("h2", { cls: "manager-dashboard-heading" });
      const sectionLink = (title: HTMLElement, label: string, icon: string, anchor?: string) => {
        const button = title.createEl("button", { cls: "manager-dashboard-section-link", attr: { title: "Open " + label + " in daily note" } });
        setIcon(button.createSpan({ cls: "manager-dashboard-heading-icon" }), icon);
        button.createSpan({ text: label });
        button.onclick = () => void this.app.workspace.openLinkText(file.path + (anchor ? "#" + anchor : ""), file.path, true);
      };
      sectionLink(tasksTitle, "Tasks", "list-todo", taskSections[0]?.heading);
      const counts = heading.createSpan({ cls: "manager-today-muted" });
      const updateCounts = () => {
        const pending = checklist.filter(item => item.status === " ").length;
        counts.setText(pending + " open · " + (checklist.length - pending) + " done");
      };
      updateCounts();
      if (!taskSections.length) section.createDiv({ cls: "manager-today-muted", text: "No tasks section in this note." });
      let saving = false;
      for (const match of taskSections) {
        const panel = section.createDiv({ cls: "manager-today-panel" });
        const body = panel.createDiv({ cls: "markdown-rendered" });
        await MarkdownRenderer.render(this.app, match.body, body, file.path, scope);
        if (generation !== this.generation) return;
        const rows = checklist.filter(row => row.statusOffset >= match.start && row.statusOffset < match.end);
        const boxes = Array.from(body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
        const originalLists = Array.from(body.querySelectorAll("ul, ol"));
        const canGroup = boxes.length === rows.length && boxes.every(box => box.closest("li"));
        const columns = canGroup ? body.createDiv({ cls: "manager-task-columns" }) : undefined;
        const makeColumn = () => {
          const column = columns?.createDiv({ cls: "manager-task-column" });
          return column?.createEl("ul", { cls: "contains-task-list manager-task-column-list" });
        };
        const openList = makeColumn();
        const doneList = makeColumn();
        const placeTask = (item: HTMLLIElement, index: number) => {
          const list = rows[index].status === " " ? openList : doneList;
          if (!list) return;
          item.dataset.managerTaskIndex = String(index);
          const next = Array.from(list.children).find(child => Number((child as HTMLElement).dataset.managerTaskIndex) > index);
          list.insertBefore(item, next ?? null);
        };
        boxes.forEach((box, index) => {
          const row = rows[index];
          box.disabled = boxes.length !== rows.length || !row || !/^[ xX]$/.test(row.status);
          if (box.disabled) {
            const item = box.closest("li");
            if (canGroup && item) placeTask(item, index);
            return;
          }
          const checkbox = box.cloneNode(true) as HTMLInputElement;
          checkbox.disabled = false;
          box.replaceWith(checkbox);
          const item = checkbox.closest("li");
          const updateStyle = () => {
            checkbox.checked = row.status.toLowerCase() === "x";
            item?.toggleClass("manager-task-completed", checkbox.checked);
            item?.setAttribute("data-task", row.status);
            item?.toggleClass("is-checked", checkbox.checked);
            checkbox.setAttribute("data-task", row.status);
          };
          updateStyle();
          if (item) placeTask(item, index);
          checkbox.addEventListener("click", event => {
            event.stopImmediatePropagation();
            event.preventDefault();
            if (saving) return;
            saving = true;
            const status = row.status === " " ? "x" : " ";
            checkbox.disabled = true;
            void (async () => {
              try {
                let updated = source;
                await this.notes.editTasks(file, current => {
                  if (current !== source) throw new Error("Note has changed");
                  updated = current.slice(0, row.statusOffset) + status + current.slice(row.statusOffset + 1);
                  return updated;
                });
                source = updated;
                row.status = status;
                updateStyle();
                if (item) placeTask(item, index);
                updateCounts();
              } catch {
                new Notice("Could not save the task. Refresh and try again.");
              } finally {
                saving = false;
                checkbox.disabled = false;
              }
            })();
          });
        });
        for (const list of originalLists.reverse()) if (!list.children.length) list.remove();
        body.onclick = event => {
          const link = (event.target instanceof Element ? event.target : null)?.closest("a.internal-link");
          const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
          if (path) { event.preventDefault(); event.stopPropagation(); void this.app.workspace.openLinkText(path, file.path, true); }
        };
      }
      const trackerSections = found.filter(item => item.kind === "trackers");
      const trackers = root.createEl("section", { cls: "manager-today-section manager-today-section-trackers" });
      const trackerHeader = trackers.createDiv({ cls: "manager-today-section-header" });
      const trackerTitle = trackerHeader.createEl("h2", { cls: "manager-dashboard-heading" });
      sectionLink(trackerTitle, "Trackers", "activity", trackerSections[0]?.heading);
      if (!trackerSections.length) trackers.createDiv({ cls: "manager-today-muted", text: "No trackers section in this note." });
      for (const match of trackerSections) {
        const panel = trackers.createDiv({ cls: "manager-today-panel" });
        const body = panel.createDiv({ cls: "markdown-rendered" });
        await MarkdownRenderer.render(this.app, match.body, body, file.path, scope);
        if (generation !== this.generation) return;
        body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach(box => { box.disabled = true; });
        body.onclick = event => {
          const link = (event.target instanceof Element ? event.target : null)?.closest("a.internal-link");
          const path = link?.getAttribute("data-href") ?? link?.getAttribute("href");
          if (path) { event.preventDefault(); event.stopPropagation(); void this.app.workspace.openLinkText(path, file.path, true); }
        };
      }
    } catch { if (generation === this.generation) root.createEl("p", { text: "Could not read the selected note." }); }
    if (generation === this.generation) root.appendChild(timeline);
  }
}

export function registerTodayView(plugin: Plugin, getActivitySettings: () => ActivitySettings): void {
  const notes = new NoteTimeline(plugin);
  const calendar = new AppleSchedule(plugin);
  plugin.registerView(VIEW_TYPE, leaf => new TodayView(leaf, getActivitySettings, notes, calendar));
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
