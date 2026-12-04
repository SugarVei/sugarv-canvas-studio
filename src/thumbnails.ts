const images = import.meta.glob<string>("../library/thumbnails/*.webp", {
  eager: true,
  import: "default",
});

export function widgetThumbnail(id: string): string {
  return images[`../library/thumbnails/${id}.webp`] ?? "";
}
