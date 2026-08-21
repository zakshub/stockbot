import { describe, expect, it } from 'vitest';
import { toSessionDate, toUtcIso } from '../../src/shared/date';

describe('date helpers', () => {
  it('stores UTC and derives the Pakistan session date independently', () => {
    const instant = new Date('2026-08-20T20:30:00.000Z');
    expect(toUtcIso(instant)).toBe('2026-08-20T20:30:00.000Z');
    expect(toSessionDate(instant, 'Asia/Karachi')).toBe('2026-08-21');
  });
});
