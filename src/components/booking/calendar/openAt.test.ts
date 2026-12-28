import { describe, expect, it } from 'vitest';
import { calendarForRange, whyNotOffered } from './openAt';

const row = (from: string, to: string, pause: [string, string] | null = null, isOpen = true) =>
  ({ isOpen, startTime: from, endTime: to, breakStart: pause?.[0] ?? null, breakEnd: pause?.[1] ?? null });
const at = (h: number, minutes = 30) => ({ start: h * 60, end: h * 60 + minutes });

describe('calendarForRange', () => {
  const calendars = [{ id: 'late' }, { id: 'busy' }, { id: 'free' }];
  const hours: Record<string, ReturnType<typeof row>> = { late: row('11:00:00', '16:00:00'), busy: row('08:00:00', '16:00:00'), free: row('08:00:00', '16:00:00') };
  const pick = (range: { start: number; end: number }, taken: (id: string) => boolean = (id) => id === 'busy') => calendarForRange(calendars, (id) => hours[id], taken, range)?.id;

  it('skips a calendar that opens later and one with a booking there', () => {
    expect(pick(at(10))).toBe('free');
  });
  it('takes the first when it is open and free', () => {
    expect(pick(at(13))).toBe('late');
  });
  it('prefers one that works then, though booked, to one that does not', () => {
    expect(pick(at(10), (id) => id !== 'late')).toBe('busy');
  });
  it('never offers a closed calendar while another works that day', () => {
    expect(calendarForRange([{ id: 'a' }, { id: 'b' }], (id) => (id === 'a' ? row('08:00', '16:00', null, false) : row('12:00', '16:00')), () => false, at(10))?.id).toBe('b');
  });
  it('has nothing to choose from without calendars', () => {
    expect(calendarForRange([], () => undefined, () => false, at(10))).toBeNull();
  });
});

describe('whyNotOffered', () => {
  it('outside the hours says the hours, not that somebody is there', () => {
    expect(whyNotOffered([row('11:00:00', '16:00:00')], at(10), 'Fyzio')).toBe('kalendář Fyzio má v tento den otevřeno 11:00–16:00.');
  });
  it('names the break it runs into', () => {
    expect(whyNotOffered([row('08:00:00', '16:00:00', ['12:00:00', '12:30:00'])], { start: 11 * 60 + 45, end: 12 * 60 + 15 }, 'Fyzio')).toBe('zasahuje do pauzy 12:00–12:30.');
  });
  it('inside the hours it is taken', () => {
    expect(whyNotOffered([row('08:00:00', '16:00:00')], at(10), 'Fyzio')).toBe('v kalendáři Fyzio ten čas není volný.');
  });
});
