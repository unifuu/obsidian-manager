import { attachJottingLinks } from "./jotting-links";
import { defaultJottingTime, formatMinutes, resolveJottingTime, shiftJottingTime } from "../timeline/jotting-time";
import { renderDailyTimeline } from "../timeline/daily-timeline";
import { NoteTimeline } from "../timeline/note-timeline";
import { attachRelatedNotesEditor } from "../timeline/related-notes-editor";
import { AppleSchedule } from "../timeline/calendar-timeline";
import { Component, getFrontMatterInfo, ItemView, MarkdownRenderer, MarkdownView, Notice, Plugin, WorkspaceLeaf, setIcon } from "obsidian";
import { isDailyNote } from "./activity";
import { renderJournalReview } from "./journal-history-view";
import { renderTimelineStream, shiftStreamDay } from "./stream-view";
import { findSections, isoWeek, localDay, taskLines } from "./today-model";

const VIEW_TYPE = "manager-today";
let nextTimeOptionsId = 0;

class TodayView extends ItemView {
  private renderScope?: Component;
  private generation = 0;
  private draft = "";
  private draftRelatedNotes: readonly string[] = [];
  private draftTiming?: { day: string; start: string };
  private sending = false;
  private selectedDay?: Date;
  private streamDay?: Date;
  private tab: "Today" | "Stream" | "Review" = "Today";
  constructor(leaf: WorkspaceLeaf, private notes: NoteTimeline, private calendar: AppleSchedule, private getCoverField: () => string) { super(leaf); }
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
    const root = this.contentEl.createDiv({ cls: "manager-today-page" + (this.tab === "Stream" ? " manager-stream-page" : "") });
    const now = new Date();
    const selected = (this.tab === "Stream" ? this.streamDay : this.selectedDay) ?? now;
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
    for (const name of ["Today", "Stream", "Review"] as const) {
      const label = name === "Stream" ? "Timeline" : name;
      const button = nav.createEl("button", { text: label, cls: this.tab === name ? "is-active" : "", attr: { title: label, "aria-label": label, "aria-pressed": String(this.tab === name) } });
      button.onclick = () => {
        if (this.tab === name) return;
        this.tab = name;
        if (name === "Today") this.selectedDay = undefined;
        void this.refresh();
      };
    }
    if (this.tab === "Stream") {
      if (!isToday) {
        const today = actions.createEl("button", { attr: { title: "Go to today", "aria-label": "Go to today" } });
        setIcon(today, "calendar-days");
        today.onclick = () => { this.streamDay = undefined; void this.refresh(); };
      }
      renderTimelineStream(this.app, root, scope, selected, now, this.notes, this.getCoverField, amount => {
        this.streamDay = shiftStreamDay(selected, amount);
        void this.refresh();
      });
      return;
    }
    if (this.tab !== "Today") {
      await renderJournalReview(this.app, root, scope, () => generation === this.generation);
      return;
    }
    if (!isToday) {
      const today = actions.createEl("button", { attr: { title: "Go to today", "aria-label": "Go to today" } })
      setIcon(today, "calendar-days");
      today.onclick = () => { this.selectedDay = undefined; void this.refresh(); };
    }
    const calendar = root.createDiv({ cls: "manager-today-calendar" });
    const shift = (amount: number) => {
      const date = new Date(selected);
      date.setDate(date.getDate() + amount);
      this.selectedDay = date;
      void this.refresh();
    };
    const prev = calendar.createEl("button", { cls: "manager-today-calendar-arrow", attr: { title: "Previous week", "aria-label": "Previous week" } });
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
    const next = calendar.createEl("button", { cls: "manager-today-calendar-arrow", attr: { title: "Next week", "aria-label": "Next week" } });
    setIcon(next, "chevron-right");
    next.onclick = () => shift(7);
    const timeline = root.createDiv();
    renderDailyTimeline(this.app, timeline, scope, selected, this.notes, this.calendar, this.getCoverField);
    if (day <= localDay(now)) {
      const composer = root.createDiv({ cls: "manager-today-composer" });
      const captureHeader = composer.createDiv({ cls: "manager-today-section-header" });
      const logTitle = captureHeader.createEl("h2", { cls: "manager-dashboard-heading" });
      setIcon(logTitle.createSpan({ cls: "manager-dashboard-heading-icon" }), "notebook-pen");
      logTitle.createSpan({ text: "Log" });
      const captureBox = composer.createDiv({ cls: "manager-today-capture-box" });
      const input = captureBox.createEl("textarea", { attr: { rows: "1", placeholder: "Write something…", "aria-label": "Log" } });
      input.value = this.draft;
      input.oninput = () => { this.draft = input.value; };
      const sourcePath = this.notes.monthlyPath(day);
      const closeSuggestions = attachJottingLinks(this.app, scope, input, captureBox, sourcePath, this.getCoverField);
      const refreshRelatedNotes = attachRelatedNotesEditor(this.app, scope, input, captureBox, sourcePath,
        () => this.draftRelatedNotes, links => { this.draftRelatedNotes = links; });
      const controls = captureBox.createDiv({ cls: "manager-today-actions" });
      const timingButton = controls.createEl("button", { attr: { title: "Choose activity time", "aria-label": "Choose activity time", "aria-expanded": "false" } });
      setIcon(timingButton, "clock");
      const timing = captureBox.createDiv({ cls: "manager-jotting-time" });
      let timed = this.draftTiming?.day === day || !isToday;
      const initialStart = this.draftTiming?.day === day ? this.draftTiming.start : defaultJottingTime(now);
      const options = timing.createEl("datalist", { attr: { id: "manager-jotting-times-" + (++nextTimeOptionsId) } });
      for (let minute = 0; minute < 1440; minute += 30) options.createEl("option", { attr: { value: formatMinutes(minute) } });
      const field = (label: string, value: string) => {
        const group = timing.createEl("label", { cls: "manager-jotting-time-field" });
        group.createSpan({ text: label });
        return group.createEl("input", { type: "text", value, attr: { placeholder: "HH:mm", list: options.id, "aria-label": label } });
      };
      const start = field("Time", initialStart);
      const shiftTime = (amount: number) => {
        start.value = shiftJottingTime(start.value, amount, defaultJottingTime(new Date()));
        remember();
      };
      const earlier = timing.createEl("button", { cls: "manager-jotting-time-step", attr: { title: "30 minutes earlier", "aria-label": "30 minutes earlier" } });
      setIcon(earlier, "minus");
      earlier.onclick = () => shiftTime(-30);
      const later = timing.createEl("button", { cls: "manager-jotting-time-step", attr: { title: "30 minutes later", "aria-label": "30 minutes later" } });
      setIcon(later, "plus");
      later.onclick = () => shiftTime(30);
      const remember = () => {
        this.draftTiming = timed ? { day, start: start.value } : undefined;
      };
      const syncTiming = () => {
        timing.toggleClass("is-hidden", !timed);
        timingButton.setAttribute("aria-expanded", String(timed));
        timingButton.toggleClass("is-active", timed);
        remember();
      };
      start.oninput = remember;
      timingButton.onclick = () => {
        if (!isToday) { start.focus(); return; }
        timed = !timed;
        if (timed) {
          start.value = defaultJottingTime(new Date());
        }
        syncTiming();
        if (timed) start.focus();
      };
      syncTiming();
      const save = controls.createEl("button", { attr: { title: "Send", "aria-label": "Send" } });
      setIcon(save, "send");
      const submit = async () => {
        const text = input.value.trim();
        if (!text || this.sending) return;
        if (isToday && localDay(new Date()) !== day) { new Notice("The date changed. Refresh Today before adding an entry."); return; }
        const selection = timed ? { day, start: start.value } : undefined;
        if (selection) {
          try { resolveJottingTime(selection); }
          catch (error) { new Notice(error instanceof Error ? error.message : "Choose a valid activity time."); return; }
        }
        closeSuggestions();
        this.sending = true;
        save.disabled = true;
        input.disabled = true;
        const relatedNotes = this.draftRelatedNotes;
        refreshRelatedNotes();
        timingButton.disabled = start.disabled = earlier.disabled = later.disabled = true;
        try {
          await this.notes.jot(text, selection, relatedNotes);
          if (this.draft === input.value && this.draftRelatedNotes === relatedNotes) {
            this.draft = "";
            this.draftRelatedNotes = [];
          }
          if (generation === this.generation) {
            input.value = "";
            timed = !isToday;
            start.value = defaultJottingTime(new Date());
            syncTiming();
            input.disabled = false;
            input.focus();
          }
        } catch (error) { new Notice("Could not save the entry. Your draft is preserved. " + (error instanceof Error ? error.message : String(error))); }
        finally {
          this.sending = false;
          save.disabled = input.disabled = timingButton.disabled = start.disabled = earlier.disabled = later.disabled = false;
          if (generation === this.generation) refreshRelatedNotes();
        }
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
    const open = actions.createEl("button", { attr: { title: "Open daily note", "aria-label": "Open daily note" } })
    setIcon(open, "calendar-check");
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
      const sectionLink = (title: HTMLElement, label: string, icon: string, section?: (typeof found)[number]) => {
        const button = title.createEl("button", { cls: "manager-dashboard-section-link", attr: { title: "Open " + label + " in daily note", "aria-label": "Open " + label + " in daily note" } });
        setIcon(button.createSpan({ cls: "manager-dashboard-heading-icon" }), icon);
        button.createSpan({ text: label });
        const originalLine = section ? Math.max(0, source.slice(0, section.start).trimEnd().split("\n").length - 1) : undefined;
        button.onclick = async () => {
          const heading = this.app.metadataCache.getFileCache(file)?.headings?.find(item => item.heading === section?.heading);
          const line = heading?.position.start.line ?? originalLine;
          const leaf = this.app.workspace.getLeaf(true);
          await leaf.openFile(file, { active: true, eState: line === undefined ? {} : { line } });
          if (line !== undefined && leaf.view instanceof MarkdownView && leaf.view.getMode() === "source") {
            const position = { line, ch: 0 };
            leaf.view.editor.setCursor(position);
            leaf.view.editor.scrollIntoView({ from: position, to: position }, true);
          }
        };
      };
      sectionLink(tasksTitle, "Tasks", "list-todo", taskSections[0]);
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
        const rows = checklist.filter(row => row.statusOffset >= match.start && row.statusOffset < match.end);
        // Render the original list and its nested Markdown with a slot for each control.
        // Vault offsets identify tasks even if an embed renders extra checkboxes.
        let prefix = "manager-task-slot-";
        while (match.body.includes(prefix)) prefix += "x";
        let markdown = match.body;
        for (const row of rows.slice().reverse()) {
          const offset = row.statusOffset - match.start;
          markdown = markdown.slice(0, offset - 1) + "`" + prefix + row.statusOffset + "`" + markdown.slice(offset + 2);
        }
        await MarkdownRenderer.render(this.app, markdown, body, file.path, scope);
        if (generation !== this.generation) return;
        const slots = new Map(Array.from(body.querySelectorAll("code"))
          .filter(el => !el.closest(".internal-embed"))
          .map(el => [el.textContent, el]));
        const originalLists = Array.from(body.querySelectorAll("ul, ol"));
        const columns = body.createDiv({ cls: "manager-task-columns" });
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
        rows.forEach((row, index) => {
          const slot = slots.get(prefix + row.statusOffset);
          if (!slot) return;
          const item = slot.closest("li");
          item?.addClass("task-list-item");
          const checkbox = slot.ownerDocument.createElement("input");
          checkbox.type = "checkbox";
          checkbox.className = "manager-owned-task-checkbox";
          checkbox.disabled = !/^[ xX]$/.test(row.status);
          checkbox.setAttribute("aria-label", row.text || "Toggle task");
          slot.replaceWith(checkbox);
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
            if (saving) { event.preventDefault(); return; }
            saving = true;
            const status = row.status === " " ? "x" : " ";
            checkbox.disabled = true;
            void (async () => {
              try {
                let updated = source;
                await this.notes.editTasks(file, current => {
                  const liveSection = findSections(current, getFrontMatterInfo(current).contentStart)
                    .filter(part => part.kind === "tasks")[taskSections.indexOf(match)];
                  if (!liveSection || liveSection.heading !== match.heading) throw new Error("Task section has changed");
                  const liveRows = taskLines(liveSection.body, liveSection.start);
                  if (liveRows.length !== rows.length || liveRows.some((task, i) => task.text !== rows[i].text || task.status !== rows[i].status)) {
                    throw new Error("Task list has changed");
                  }
                  const offset = liveRows[index].statusOffset;
                  updated = current.slice(0, offset) + status + current.slice(offset + 1);
                  return updated;
                });
                source = updated;
                row.status = status;
                updateStyle();
                if (item) placeTask(item, index);
                updateCounts();
              } catch {
                updateStyle();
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
      sectionLink(trackerTitle, "Trackers", "activity", trackerSections[0]);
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

export function registerTodayView(plugin: Plugin, getCoverField: () => string, getTimelineFolder: () => string): void {
  const notes = new NoteTimeline(plugin, getTimelineFolder);
  const calendar = new AppleSchedule(plugin);
  plugin.registerView(VIEW_TYPE, leaf => new TodayView(leaf, notes, calendar, getCoverField));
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
