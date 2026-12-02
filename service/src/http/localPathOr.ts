// "//host" and "/\host" are read by browsers as another site, so only a single leading slash is ours.
export function localPathOr(to: string | null, fallback: string): string {
  return to && /^\/(?![/\\])/.test(to) ? to : fallback;
}
