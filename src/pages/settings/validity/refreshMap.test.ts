import { describe, expect, it } from 'vitest';
import { mapOutcomeText, needsRefresh } from './refreshMap';

describe('the map in the saved e-mails', () => {
  it('is drawn again when the address changed or the last try did not finish', () => {
    expect(needsRefresh(null, 'Ulice 1, Praha')).toBe(true);
    expect(needsRefresh({ address: 'Ulice 1, Praha', state: 'ok', at: '' }, 'Ulice  1, Praha ')).toBe(false);
    expect(needsRefresh({ address: 'Ulice 1, Praha', state: 'ok', at: '' }, 'Ulice 2, Praha')).toBe(true);
    expect(needsRefresh({ address: 'Ulice 1, Praha', state: 'failed', reason: 'x', at: '' }, 'Ulice 1, Praha')).toBe(true);
    expect(needsRefresh({ address: 'Nikde', state: 'notFound', at: '' }, 'Nikde')).toBe(false);
  });

  it('tells the clinic what the e-mails show', () => {
    expect(mapOutcomeText({ state: 'ok', address: 'a', label: 'a' }).severity).toBe('success');
    expect(mapOutcomeText({ state: 'notFound', address: 'Nikde 1' }).text).toContain('Nikde 1');
    expect(mapOutcomeText({ state: 'failed', address: 'a', reason: 'Služba neodpovídá.' }).text).toContain('Služba neodpovídá.');
    expect(mapOutcomeText({ state: 'noAddress' }).text).toContain('Navigovat');
  });
});
