import { App, Modal, Notice, TFile, parseYaml, stringifyYaml } from "obsidian";

type BaseDocument = Record<string, unknown>;

type CleanupPlan = {
  unusedProperties: string[];
  baseFiles: TFile[];
};

const BUILT_IN_PROPERTIES = new Set(["aliases", "cssclasses", "tags"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function propertyNameFromBaseReference(value: unknown, unusedProperties: Set<string>): string | null {
  if (typeof value !== "string") return null;
  const property = value.startsWith("note.") ? value.slice("note.".length) : value;
  return unusedProperties.has(property) ? property : null;
}

function removeUnusedPropertyReferences(base: BaseDocument, unusedProperties: Set<string>): boolean {
  let changed = false;
  const views = Array.isArray(base.views) ? base.views.filter(isRecord) : [];

  for (const view of views) {
    if (Array.isArray(view.order)) {
      const order = view.order.filter((entry) => !propertyNameFromBaseReference(entry, unusedProperties));
      if (order.length !== view.order.length) {
        view.order = order;
        changed = true;
      }
    }

    if (Array.isArray(view.sort)) {
      const sort = view.sort.filter((entry) => !isRecord(entry) || !propertyNameFromBaseReference(entry.property, unusedProperties));
      if (sort.length !== view.sort.length) {
        view.sort = sort;
        changed = true;
      }
    }

    if (isRecord(view.groupBy) && propertyNameFromBaseReference(view.groupBy.property, unusedProperties)) {
      delete view.groupBy;
      changed = true;
    }

    if (isRecord(view.columnSize)) {
      for (const property of Object.keys(view.columnSize)) {
        if (propertyNameFromBaseReference(property, unusedProperties)) {
          delete view.columnSize[property];
          changed = true;
        }
      }
    }

    if (isRecord(view.summaries)) {
      for (const property of Object.keys(view.summaries)) {
        if (propertyNameFromBaseReference(property, unusedProperties)) {
          delete view.summaries[property];
          changed = true;
        }
      }
    }
  }

  if (isRecord(base.properties)) {
    for (const property of Object.keys(base.properties)) {
      if (propertyNameFromBaseReference(property, unusedProperties)) {
        delete base.properties[property];
        changed = true;
      }
    }
  }

  return changed;
}

class PropertyCleanupModal extends Modal {
  constructor(
    app: App,
    private plan: CleanupPlan,
    private onConfirm: () => Promise<void>
  ) {
    super(app);
  }

  onOpen(): void {
    this.contentEl.createEl("h2", { text: "Clean unused property history" });
    this.contentEl.createEl("p", {
      text: "Remove " + this.plan.unusedProperties.length + " unused propert" + (this.plan.unusedProperties.length === 1 ? "y" : "ies") + " from Obsidian's property history and clean matching Base columns, sorts, groups, and summaries."
    });
    const propertyList = this.contentEl.createEl("p", { cls: "obsidian-eve-muted" });
    propertyList.setText(this.plan.unusedProperties.join(", "));
    if (this.plan.baseFiles.length) {
      this.contentEl.createEl("p", {
        text: "Matching Base configuration will be cleaned in " + this.plan.baseFiles.length + " file" + (this.plan.baseFiles.length === 1 ? "" : "s") + "."
      });
    }
    const actions = this.contentEl.createDiv({ cls: "obsidian-eve-progress-actions" });
    actions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
    const clean = actions.createEl("button", { text: "Clean", cls: "mod-warning" });
    clean.addEventListener("click", async () => {
      clean.disabled = true;
      try {
        await this.onConfirm();
        this.close();
      } catch (error) {
        console.error(error);
        new Notice("Could not clean unused properties: " + (error instanceof Error ? error.message : String(error)));
        clean.disabled = false;
      }
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class PropertyHistoryCleaner {
  constructor(private app: App) {}

  async open(): Promise<void> {
    const plan = await this.createPlan();
    if (!plan.unusedProperties.length) {
      new Notice("No unused properties were found.");
      return;
    }
    new PropertyCleanupModal(this.app, plan, () => this.clean(plan)).open();
  }

  private async createPlan(): Promise<CleanupPlan> {
    const activeProperties = new Set<string>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (frontmatter) Object.keys(frontmatter).forEach((property) => activeProperties.add(property));
    }

    const typesPath = this.app.vault.configDir + "/types.json";
    if (!await this.app.vault.adapter.exists(typesPath)) return { unusedProperties: [], baseFiles: [] };
    const typesFile = JSON.parse(await this.app.vault.adapter.read(typesPath)) as { types?: Record<string, unknown> };
    const unusedProperties = Object.keys(typesFile.types ?? {})
      .filter((property) => !BUILT_IN_PROPERTIES.has(property) && !activeProperties.has(property))
      .sort((left, right) => left.localeCompare(right));
    const unusedSet = new Set(unusedProperties);
    const baseFiles: TFile[] = [];

    for (const file of this.app.vault.getFiles().filter((candidate) => candidate.extension === "base")) {
      try {
        const base = parseYaml(await this.app.vault.read(file));
        if (isRecord(base) && removeUnusedPropertyReferences(base, unusedSet)) baseFiles.push(file);
      } catch (error) {
        console.warn("Could not inspect Base file " + file.path + ".", error);
      }
    }

    return { unusedProperties, baseFiles };
  }

  private async clean(plan: CleanupPlan): Promise<void> {
    const typesPath = this.app.vault.configDir + "/types.json";
    const typesFile = JSON.parse(await this.app.vault.adapter.read(typesPath)) as { types?: Record<string, unknown> };
    if (!isRecord(typesFile.types)) throw new Error("Obsidian property history is invalid.");
    for (const property of plan.unusedProperties) delete typesFile.types[property];
    await this.app.vault.adapter.write(typesPath, JSON.stringify(typesFile, null, 2) + "\n");

    const unusedSet = new Set(plan.unusedProperties);
    let cleanedBases = 0;
    for (const file of plan.baseFiles) {
      const base = parseYaml(await this.app.vault.read(file));
      if (!isRecord(base) || !removeUnusedPropertyReferences(base, unusedSet)) continue;
      await this.app.vault.modify(file, stringifyYaml(base));
      cleanedBases += 1;
    }

    new Notice("Cleaned " + plan.unusedProperties.length + " unused propert" + (plan.unusedProperties.length === 1 ? "y" : "ies") + " and " + cleanedBases + " Base file" + (cleanedBases === 1 ? "" : "s") + ". Reload Obsidian if the Properties menu does not refresh.", 8000);
  }
}
