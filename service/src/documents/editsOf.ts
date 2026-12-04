export type Edit = { old_string: string; new_string: string };

type Hunk = { a0: number; a1: number; b0: number; b1: number };

const count = (text: string, part: string) => (part === '' ? Infinity : text.split(part).length - 1);

// Line hunks between two versions, as Boost resource_write edits. Each hunk takes whole neighbor lines
// until its old text occurs once in `before`, so Boost can place it; hunks that then overlap are merged.
export function editsOf(before: string, after: string): Edit[] {
  if (before === after) return [];
  const a = before.split('\n');
  const b = after.split('\n');
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  }
  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    const h = { a0: i, a1: i, b0: j, b1: j };
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) {
      if (j >= m || (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) i++;
      else j++;
    }
    hunks.push({ ...h, a1: i, b1: j });
  }

  const grow = (h: Hunk) => {
    let s = h.a0;
    let e = h.a1;
    while (count(before, a.slice(s, e).join('\n')) !== 1 && (s > 0 || e < n)) {
      if (s > 0) s--;
      if (count(before, a.slice(s, e).join('\n')) !== 1 && e < n) e++;
    }
    return { s, e };
  };
  for (let k = 1; k < hunks.length; k++) {
    const p = hunks[k - 1]!;
    const c = hunks[k]!;
    if (grow(p).e >= grow(c).s) {
      hunks.splice(k - 1, 2, { a0: p.a0, a1: c.a1, b0: p.b0, b1: c.b1 });
      k = 0;
    }
  }
  return hunks.map((h) => {
    const { s, e } = grow(h);
    return {
      old_string: a.slice(s, e).join('\n'),
      new_string: [...a.slice(s, h.a0), ...b.slice(h.b0, h.b1), ...a.slice(h.a1, e)].join('\n'),
    };
  });
}
