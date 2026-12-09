import { Converter } from "opencc-js";

const convertToTraditional = Converter({ from: "cn", to: "t" });

type WikidataLabels = Record<string, { value?: string }> | undefined;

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
