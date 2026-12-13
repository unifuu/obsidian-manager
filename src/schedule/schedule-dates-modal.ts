import { App, Modal, Notice, TFile } from "obsidian";
import { localDate } from "../media-library/matching";
import { orderScheduleProperties, readSchedulePlan, SchedulePeriod, updateHistoricalPeriod, updateSchedulePeriod } from "./schedule-model";

export class ScheduleDatesModal extends Modal {
  constructor(app: App, private file: TFile, private title: string, private onSaved: () => void, private history?: SchedulePeriod) {
    super(app);
  }

  onOpen(): void {
    const plan = this.history ?? readSchedulePlan(this.app.metadataCache.getFileCache(this.file)?.frontmatter ?? {});
    this.setTitle(this.history ? "Edit finished period" : plan.start ? "Edit schedule" : "Schedule item");
    this.contentEl.createEl("p", { text: this.title });
    const field = (label: string, value: string) => {
      const row = this.contentEl.createEl("label", { cls: "manager-schedule-modal-field" });
      row.createSpan({ text: label });
      return row.createEl("input", { type: "date", value });
    };
    const start = field("Start date", plan.start ?? localDate(new Date()));
    const target = field("Target date (optional)", plan.target ?? "");
    const actions = this.contentEl.createDiv({ cls: "manager-schedule-modal-actions" });
    const cancel = actions.createEl("button", { text: "Cancel" });
    cancel.onclick = () => this.close();
    const save = actions.createEl("button", { text: "Save plan", cls: "mod-cta" });
    save.onclick = async () => {
      const startDate = start.value;
      const targetDate = target.value || undefined;
      save.disabled = true;
      try {
        await this.app.fileManager.processFrontMatter(this.file, properties => {
          if (this.history) updateHistoricalPeriod(properties, this.history, startDate, targetDate);
          else updateSchedulePeriod(properties, startDate, targetDate);
          orderScheduleProperties(properties);
        });
      } catch (error) {
        new Notice(`Could not save plan. ${error instanceof Error ? error.message : String(error)}`);
        save.disabled = false;
        return;
      }
      this.close();
      new Notice("Schedule plan saved.");
      this.onSaved();
    };
    start.focus();
  }

  onClose(): void { this.contentEl.empty(); }
}
