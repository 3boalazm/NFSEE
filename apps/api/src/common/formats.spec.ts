import { describe, expect, it } from 'vitest';
import { toCsv } from './formats.js';

describe('CSV helpers', () => {
  it('serializes structured values instead of producing [object Object]', () => {
    const csv = toCsv(['meta'], [[{ status: 'ACTIVE' }]]);

    expect(csv).not.toContain('[object Object]');
    expect(csv).toContain('""status""');
    expect(csv).toContain('ACTIVE');
  });

  it('keeps spreadsheet formula-injection protection', () => {
    const csv = toCsv(['value'], [['=2+2']]);

    expect(csv).toContain("'=2+2");
  });

  it('formats dates and arrays consistently', () => {
    const csv = toCsv(
      ['date', 'tags'],
      [[new Date('2026-12-17T00:00:00.000Z'), ['one', 'two']]],
    );

    expect(csv).toContain('2026-12-17T00:00:00.000Z');
    expect(csv).toContain('one; two');
  });
});
