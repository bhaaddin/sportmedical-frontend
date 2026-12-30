import { describe, expect, it } from 'vitest';
import { DRAWN_VERSION, mapOutcomeText, needsRefresh } from './refreshMap';

describe('the map in the saved e-mails', () => {
  it('is drawn again when the address, the name or the hours changed or the last try did not finish', () => {
    const now = { address: 'Ulice 1, Praha', name: 'Ordinace', hours: 'Po 8–12' };
    const done = { ...now, drawn: DRAWN_VERSION, state: 'ok' as const, at: '' };
    expect(needsRefresh(null, now)).toBe(true);
    expect(needsRefresh(done, { ...now, address: 'Ulice  1, Praha ' })).toBe(false);
    expect(needsRefresh(done, { ...now, address: 'Ulice 2, Praha' })).toBe(true);
    expect(needsRefresh(done, { ...now, name: 'Jiná ordinace' })).toBe(true);
    expect(needsRefresh(done, { ...now, hours: 'Po 8–14' })).toBe(true);
    expect(needsRefresh({ address: now.address, state: 'ok', at: '' }, now)).toBe(true); // an older record
    expect(needsRefresh({ ...done, drawn: 1 }, now)).toBe(true); // drawn before the list of needed details
    expect(needsRefresh({ ...done, state: 'failed', reason: 'x' }, now)).toBe(true);
    expect(needsRefresh({ ...done, state: 'notFound' }, now)).toBe(false);
  });

  it('tells the clinic what the e-mails show', () => {
    expect(mapOutcomeText({ state: 'ok', address: 'a', label: 'a' }).severity).toBe('success');
    expect(mapOutcomeText({ state: 'notFound', address: 'Nikde 1' }).text).toContain('Nikde 1');
    expect(mapOutcomeText({ state: 'failed', address: 'a', reason: 'Služba neodpovídá.' }).text).toContain('Služba neodpovídá.');
    expect(mapOutcomeText({ state: 'noAddress' }).text).toContain('Navigovat');
  });
});
