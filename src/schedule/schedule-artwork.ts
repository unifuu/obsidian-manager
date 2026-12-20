/** Try the banner first, then the cover if the banner cannot be loaded. */
export function renderScheduleArtwork(
  parent: HTMLElement, cls: string, banner?: string | null, cover?: string | null,
  onLoad?: () => void, onMissing?: () => void
): void {
  const images = [...new Set([banner, cover].filter((url): url is string => !!url))];
  const first = images.shift();
  if (!first) { onMissing?.(); return; }
  const image = parent.createEl("img", {
    cls, attr: { alt: "", loading: "lazy", referrerpolicy: "no-referrer", "aria-hidden": "true" }
  });
  image.onload = () => onLoad?.();
  image.onerror = () => {
    const next = images.shift();
    if (next) image.src = next;
    else {
      image.remove();
      onMissing?.();
    }
  };
  image.src = first;
}
