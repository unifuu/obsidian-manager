export interface TextNormalizationRule {
  from: string;
  to: string;
}

export const DEFAULT_TEXT_NORMALIZATION_RULES: readonly TextNormalizationRule[] = [
  { from: "　", to: " " },
  { from: "ー", to: "-" },
  { from: "：", to: ":" },
  { from: "！", to: "!" },
  { from: "？", to: "?" },
  { from: "＞", to: ">" },
  { from: "”", to: "\"" },
  { from: "’", to: "'" },
  { from: "＠", to: "@" }
];

function isSingleCharacter(value: unknown): value is string {
  return typeof value === "string" && Array.from(value).length === 1;
}

function isJapaneseWordCharacter(character: string | undefined): boolean {
  return character !== undefined && /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff66-\uff9d]/u.test(character);
}

export function normalizeTextNormalizationRules(value: unknown): TextNormalizationRule[] {
  if (!Array.isArray(value)) return [...DEFAULT_TEXT_NORMALIZATION_RULES];
  return value.flatMap((rule) => {
    if (!rule || typeof rule !== "object" || !isSingleCharacter(rule.from) || typeof rule.to !== "string") return [];
    return [{
      from: rule.from,
      to: rule.to
    }];
  });
}

/** Converts characters according to ordered user-configured rules. */
export function normalizeFullWidthCharacters(text: string, rules: readonly TextNormalizationRule[]): string {
  const rulesByCharacter = new Map(rules.map((rule) => [rule.from, rule]));
  const characters = Array.from(text);
  return characters.map((character, index) => {
    const rule = rulesByCharacter.get(character);
    if (!rule) return character;
    if (character === "ー" && (
      isJapaneseWordCharacter(characters[index - 1]) || isJapaneseWordCharacter(characters[index + 1])
    )) return character;
    return rule.to;
  }).join("");
}
