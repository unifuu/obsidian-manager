export interface GameImage {
  image_id?: string;
  width?: number;
  height?: number;
}

export function gameBannerUrl(artworks: readonly GameImage[] = [], screenshots: readonly GameImage[] = []): string | undefined {
  for (const images of [artworks, screenshots]) {
    const image = images.find(({ image_id, width, height }) =>
      typeof image_id === "string" && /^[a-z0-9_-]+$/i.test(image_id)
      && typeof width === "number" && typeof height === "number" && height > 0 && width / height >= 1.4);
    if (image) return `https://images.igdb.com/igdb/image/upload/t_screenshot_huge/${image.image_id}.jpg`;
  }
}
