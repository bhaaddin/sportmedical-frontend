import { describe, expect, it } from 'vitest';
import { freeCount, freePlaces, neighbour, placesOn } from './changeModel';

/* January is CET: 08:00Z = 09:00 Prague. */
const slot = (from: string, to: string) => ({ startUtc: `2027-01-14T${from}:00Z`, endUtc: `2027-01-14T${to}:00Z` });
const booking = { calendarId: 'c1', activityId: 'a1', startUtc: '2027-01-14T08:00:00Z' };
const answer = [{ calendarId: 'c1', slots: [slot('08:00', '08:30'), slot('08:15', '08:45'), slot('10:00', '10:30')] }];

describe('freePlaces', () => {
  it('leaves out the booking’s own time when nothing would change', () => {
    expect(freePlaces(answer, booking, 'a1').map((p) => p.start)).toEqual([9 * 60 + 15, 11 * 60]);
  });

  it('names the original time when the činnost is another one', () => {
    expect(freePlaces(answer, booking, 'a2').map((p) => p.original)).toEqual([true, false, false]);
  });

  it('keeps the original time in another calendar: that is a change', () => {
    expect(freePlaces([{ calendarId: 'c2', slots: [slot('08:00', '08:30')] }], booking, 'a1')).toHaveLength(1);
  });

  it('draws a place down to the next start, or to its own end when the next one is further', () => {
    expect(freePlaces(answer, booking, 'a2').map((p) => [p.start, p.until])).toEqual([[540, 555], [555, 585], [660, 690]]);
  });
});

describe('neighbour', () => {
  it('steps within the same calendar and stops at the edges', () => {
    const places = freePlaces([...answer, { calendarId: 'c2', slots: [slot('08:05', '08:35')] }], booking, 'a2');
    const first = places.find((p) => p.calendarId === 'c1')!;
    const next = neighbour(places, first, 1)!;
    expect([next.calendarId, next.start]).toEqual(['c1', 555]);
    expect(neighbour(places, first, -1)).toBeNull();
    expect(placesOn(places, '2027-01-15')).toEqual([]);
  });
});

it('counts in Czech', () => {
  expect([0, 1, 3, 5].map(freeCount)).toEqual(['bez volna', '1 volný čas', '3 volné časy', '5 volných časů']);
});
