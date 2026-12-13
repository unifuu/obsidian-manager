import { Converter } from "opencc-js";
import { normalizedGameTitle } from "./game-search-ranking";

const convertToTraditional = Converter({ from: "cn", to: "t" });

type WikidataLabels = Record<string, { value?: string }> | undefined;

const PUBLISHED_GAME_TITLES = new Map([
  // PlayStation's Traditional Chinese announcement: https://blog.zh-hant.playstation.com/?p=28034
  [normalizedGameTitle("Ghost of Tsushima: Director's Cut"), "對馬戰鬼 導演剪輯版"]
]);

export function publishedTraditionalChineseGameTitle(name: string): string | undefined {
  return PUBLISHED_GAME_TITLES.get(normalizedGameTitle(name));
}

export function toTraditional(value: string): string {
  return convertToTraditional(value);
}

export function preferredTraditionalChineseTitle(labels: WikidataLabels): string | undefined {
  const hongKongTitle = labels?.["zh-hk"]?.value?.trim();
  if (hongKongTitle) return hongKongTitle;

  const taiwanTitle = labels?.["zh-tw"]?.value?.trim();
  if (taiwanTitle) return taiwanTitle;

  const traditionalTitle = labels?.["zh-hant"]?.value?.trim();
  if (traditionalTitle) return traditionalTitle;

  const mainlandTitle = labels?.zh?.value?.trim();
  return mainlandTitle ? toTraditional(mainlandTitle) : undefined;
}
