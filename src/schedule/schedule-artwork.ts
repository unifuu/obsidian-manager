/** Artwork roll speed at 1.0x, in rendered pixels per second. */
export const SCHEDULE_ARTWORK_BASE_PIXELS_PER_SECOND = 10;
/** Fraction of each roll spent moving; the rest is the hold at each end
 * (see the manager-schedule-artwork-pan keyframes in styles.css). */
export const SCHEDULE_ARTWORK_MOVING_FRACTION = 0.8;
/** Pan distances below this are not worth animating. */
export const SCHEDULE_ARTWORK_MIN_PAN_PIXELS = 12;

/**
 * Vertical distance the artwork actually travels inside a bar.
 * With object-fit: cover the image is scaled to cover the bar, so its
 * rendered height is naturalHeight * max(barWidth / naturalWidth,
 * barHeight / naturalHeight); the pan distance is the overflow.
 * A portrait book cover in a wide bar overflows far more than a
 * landscape game banner, which is why a shared duration made books
 * roll faster than games.
 */
export function scheduleArtworkPanDistance(
  barWidth: number, barHeight: number, naturalWidth: number, naturalHeight: number
): number {
  if (!(barWidth > 0) || !(barHeight > 0) || !(naturalWidth > 0) || !(naturalHeight > 0)) return 0;
  const scale = Math.max(barWidth / naturalWidth, barHeight / naturalHeight);
  return Math.max(0, naturalHeight * scale - barHeight);
}

/**
 * Roll duration so every image moves at the same pixels per second:
 * base speed (10 px/s at 1.0x) times the user's 0.1x-2.0x multiplier,
 * measured over the moving part of the animation. Returns 0 when the
 * pan distance is too small to animate.
 */
export function scheduleArtworkDurationSeconds(panDistance: number, speed: number): number {
  if (!(panDistance >= SCHEDULE_ARTWORK_MIN_PAN_PIXELS) || !(speed > 0)) return 0;
  return panDistance / (SCHEDULE_ARTWORK_BASE_PIXELS_PER_SECOND * speed * SCHEDULE_ARTWORK_MOVING_FRACTION);
}

/** Try the banner first, then the cover if the banner cannot be loaded. */
export function renderScheduleArtwork(
  parent: HTMLElement, cls: string, banner?: string | null, cover?: string | null,
  onLoad?: (image: HTMLImageElement) => void, onMissing?: () => void
): void {
  const images = [...new Set([banner, cover].filter((url): url is string => !!url))];
  const first = images.shift();
  if (!first) { onMissing?.(); return; }
  const image = parent.createEl("img", {
    cls, attr: { alt: "", loading: "lazy", referrerpolicy: "no-referrer", "aria-hidden": "true" }
  });
  image.onload = () => onLoad?.(image);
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
