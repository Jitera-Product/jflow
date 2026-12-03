// slugId is the last "-" part of the project segment: .../project/us-region-cleanup-33293140d6c1/overview
export function slugOfProjectUrl(text: string): string | null {
  const seg = /https?:\/\/[^\s<>()]+?\/project\/([^/\s<>()\]]+)/.exec(text)?.[1];
  return seg ? seg.slice(seg.lastIndexOf('-') + 1) || null : null;
}
