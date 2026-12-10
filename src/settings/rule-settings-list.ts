import { Setting, setIcon } from "obsidian";

interface RuleListOptions<T> {
  empty: string;
  create: () => T;
  save: () => Promise<void>;
  render: (setting: Setting, rule: T, index: number) => void;
}

export function renderRuleSettingsList<T>(page: HTMLElement, rules: T[], options: RuleListOptions<T>): void {
  const toolbar = page.createDiv({ cls: "manager-settings-rule-toolbar" });
  const add = toolbar.createEl("button", {
    cls: "clickable-icon", attr: { type: "button", "aria-label": "Add rule", title: "Add rule" }
  });
  setIcon(add, "plus");
  const list = page.createDiv({ cls: "manager-settings-rules" });

  const draw = () => {
    list.empty();
    if (!rules.length) list.createDiv({ cls: "manager-settings-empty", text: options.empty });
    for (const [index, rule] of rules.entries()) {
      const row = new Setting(list);
      options.render(row, rule, index);
      row.addExtraButton(button => button.setIcon("trash").setTooltip(`Remove rule ${index + 1}`).onClick(async () => {
        rules.splice(index, 1);
        draw();
        focusRule(Math.min(index, rules.length - 1));
        await options.save();
      }));
    }
  };
  const focusRule = (index: number) => {
    const input = list.children[index]?.querySelector<HTMLInputElement>("input");
    (input ?? add).focus();
  };
  add.onclick = async () => {
    rules.push(options.create());
    draw();
    focusRule(rules.length - 1);
    await options.save();
  };
  draw();
}
