import { slugOfProjectUrl } from '../linear/slugOfProjectUrl.js';

// The line is "URL: <url>", or "Linear: <url>" in older files; the url may be bare, in <>, or a [text](url) link.
export function slugOfStatus(md: string): string | null {
  const line = /^(?:URL|Linear):(.*)$/m.exec(md)?.[1];
  return line ? slugOfProjectUrl(line) : null;
}
