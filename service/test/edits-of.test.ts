import { describe, expect, it } from 'vitest';
import { editsOf } from '../src/documents/editsOf.js';

const apply = (text: string, edits: ReturnType<typeof editsOf>) =>
  edits.reduce((t, e) => {
    expect(t.split(e.old_string).length - 1, e.old_string).toBe(1);
    return t.replace(e.old_string, () => e.new_string);
  }, text);

const STATUS = [
  '# Status - X', '', 'URL: https://linear.app/x/project/x-abc', '',
  '| # | Stage | Status | File | Updated | By |', '| --- | --- | --- | --- | --- | --- |',
  '| 1 | Intent | not started | 1-intent.md | | |', '| 2 | Spec | not started | 2-spec.md | | |', '',
  '## Build', '', '| Issue | Repo |', '| --- | --- |', '',
  '## Gates', '', '| Gate | From |', '| --- | --- |', '',
  '## Log', '', '- 2026-12-04 - Intent - eve - folder created', '',
].join('\n');

describe('editsOf', () => {
  it('nothing changed: no edits', () => {
    expect(editsOf(STATUS, STATUS)).toEqual([]);
  });
  it('a stage row and a log line: two small edits, each placed once', () => {
    const after = STATUS
      .replace('| 1 | Intent | not started | 1-intent.md | | |', '| 1 | Intent | in progress | 1-intent.md | 2026-12-04 | Flow agent |')
      .replace('folder created\n', 'folder created\n- 2026-12-04 - Intent - Flow agent - started\n');
    const edits = editsOf(STATUS, after);
    expect(edits).toEqual([
      { old_string: '| 1 | Intent | not started | 1-intent.md | | |', new_string: '| 1 | Intent | in progress | 1-intent.md | 2026-12-04 | Flow agent |' },
      { old_string: '- 2026-12-04 - Intent - eve - folder created', new_string: '- 2026-12-04 - Intent - eve - folder created\n- 2026-12-04 - Intent - Flow agent - started' },
    ]);
    expect(apply(STATUS, edits)).toBe(after);
  });
  it('a row added under a table header that repeats takes neighbor lines until it is unique', () => {
    const after = STATUS.replace('| Gate | From |\n| --- | --- |\n', '| Gate | From |\n| --- | --- |\n| g1 | flow:intent |\n');
    const edits = editsOf(STATUS, after);
    expect(edits).toHaveLength(1);
    expect(edits[0]!.old_string).toContain('| Gate | From |');
    expect(apply(STATUS, edits)).toBe(after);
  });
  it('a whole rewrite still applies', () => {
    const after = '# Intent\n\n**Problem.** New text.\n';
    expect(apply('# Intent\n\n**Problem.** Old.\n\n**Outcome.** x\n', editsOf('# Intent\n\n**Problem.** Old.\n\n**Outcome.** x\n', after))).toBe(after);
  });
});
