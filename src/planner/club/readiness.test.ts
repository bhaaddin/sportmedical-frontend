import { describe, expect, it } from 'vitest';
import type { ReadinessPlayer } from '../../api/clubReadiness';
import { paperworkState } from '../../api/clubReadiness';
import { figuresFrom, figuresOf, missingSteps, percentTaken, playerState, rangeWords, sentSummary, toPlayers, visitWords } from './readiness';

const player = (over: Partial<ReadinessPlayer> = {}): ReadinessPlayer => ({
  appointmentId: 'p1', startUtc: '2027-01-26T07:00:00Z', endUtc: '2027-01-26T08:00:00Z', patientId: 'x', name: 'Adam Novotný', hasEmail: true, upcoming: true,
  registration: 'onCard', questionnaire: 'done', report: 'done', reportReturned: false, waitingReports: [], atTheDesk: [], ready: true, requestedAtUtc: null, ...over,
});

describe('a player of a club order', () => {
  it('owes something, waits for the desk, or is ready', () => {
    expect(playerState(player())).toBe('ready');
    expect(playerState(player({ report: 'toCheck', ready: false }))).toBe('toCheck');
    expect(playerState(player({ report: 'toCheck', questionnaire: 'missing', ready: false }))).toBe('missing');
    expect(missingSteps(player({ questionnaire: 'expired', report: 'missing' }))).toEqual(['questionnaire', 'report']);
  });
  it('a state this build does not know never passes for ready', () => {
    expect(paperworkState.parse('something-new')).toBe('missing');
  });
});

describe('the figures of a činnost', () => {
  it('count the places taken and, apart from them, the players who have everything', () => {
    const f = figuresOf({ activityId: 'a', name: 'Komplexní', seats: 15, reportValidityMonths: 12, players: [player(), player({ report: 'missing', ready: false }), player({ report: 'toCheck', ready: false })] });
    expect(f).toMatchObject({ seats: 15, taken: 3, ready: 1, missing: 1 });
    expect(percentTaken(f)).toBe(20);
  });
  it('without the players the orders say how full it is, and nothing is claimed about readiness', () => {
    const seats = { activityId: 'a', activityName: 'Komplexní', seats: 10, registered: 4 };
    expect(figuresFrom(undefined, [{ activitySeats: [seats] }, { activitySeats: [{ ...seats, seats: 5, registered: 1 }] }] as never)).toEqual([
      { activityId: 'a', name: 'Komplexní', seats: 15, taken: 5, ready: null, missing: 0 },
    ]);
  });
  it('a percentage never divides by zero or passes a hundred', () => {
    expect(percentTaken({ seats: 0, taken: 0 })).toBe(0);
    expect(percentTaken({ seats: 2, taken: 3 })).toBe(100);
  });
});

describe('the words', () => {
  it('say days the Czech way', () => {
    expect(visitWords('2027-01-26T09:00:00Z')).toBe('V úterý 26. ledna v 10:00');
    expect(visitWords('2027-01-27T07:00:00Z')).toBe('Ve středu 27. ledna v 8:00');
    expect(rangeWords('2027-01-26', '2027-01-28')).toBe('26. až 28. ledna 2027');
    expect(rangeWords('2027-01-30', '2027-02-02')).toBe('30. ledna až 2. února 2027');
    expect(rangeWords('2026-12-30', '2027-01-02')).toBe('30. prosince 2026 až 2. ledna 2027');
    expect([1, 2, 5].map(toPlayers)).toEqual(['jednomu hráči', '2 hráčům', '5 hráčům']);
  });
  it('sending to several says how many it reached and why not the rest', () => {
    expect(sentSummary(['Queued', 'NoAddress', 'NoAddress', 'Queued'])).toEqual({ sent: 2, problems: ['Hráč nemá zadaný e-mail. (2×)'] });
  });
});
