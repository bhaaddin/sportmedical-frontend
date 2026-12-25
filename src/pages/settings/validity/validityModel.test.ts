import { describe, expect, it } from 'vitest';
import type { ValiditySettings, ValidityStep } from '../../../api/validity';
import { SETTINGS, STEPS } from '../../validity/testSupport';
import { amountOf, bookingChoice, directionOf, newStep, nextFreeOffset, normalised, offsetFrom, PALETTES, sortedSteps, validate, kindOf, sampleOffset, withTemplateTexts } from './validityModel';

const settings = (over: Partial<ValiditySettings> = {}): ValiditySettings => ({ ...SETTINGS, ...over });
const steps = (): ValidityStep[] => STEPS.items.map((s) => ({ ...s }));

describe('step offsets', () => {
  it('splits and joins an offset', () => {
    expect([directionOf(-30), directionOf(0), directionOf(14)]).toEqual(['before', 'on', 'after']);
    expect(amountOf(-30)).toBe(30);
    expect(offsetFrom('before', 30)).toBe(-30);
    expect(offsetFrom('on', 99)).toBe(0);
    expect(offsetFrom('after', 999)).toBe(180);
    expect(offsetFrom('before', Number.NaN)).toBe(-1);
  });
  it('proposes the next free day', () => {
    expect(nextFreeOffset([-30, 14])).toBe(-7);
    expect(nextFreeOffset([-30, -7, 0, 14])).toBe(-14);
    expect(nextFreeOffset([-30, -7, 14])).not.toBe(0); // a new step never starts on the day, whose days field is closed
    expect(newStep([-30]).offsetDays).toBe(-7);
    expect(newStep([-30]).id).toBeNull();
    expect(sortedSteps([{ offsetDays: 14 }, { offsetDays: -30 }]).map((s) => s.offsetDays)).toEqual([-30, 14]);
  });
});

describe('validate', () => {
  it('accepts what the server sent', () => {
    expect(validate(settings(), steps()).any).toBe(false);
  });
  it('checks hours, limits, months, colours, urls and steps', () => {
    expect(validate(settings({ sendFromHour: 18, sendToHour: 9 }), steps()).fields.sendToHour).toBeDefined();
    expect(validate(settings({ sendToHour: 24 }), steps()).fields.sendToHour).toBeDefined();
    expect(validate(settings({ dailyLimit: 0 }), steps()).fields.dailyLimit).toBeDefined();
    expect(validate(settings({ defaultValidityMonths: Number.NaN }), steps()).fields.defaultValidityMonths).toBeDefined();
    expect(validate(settings({ examTypes: [{ name: ' ', validityMonths: 99 }] }), steps()).fields['examType.0.name']).toBeDefined();
    expect(validate(settings({ look: { ...SETTINGS.look, brandColor: 'red' } }), steps()).fields.brandColor).toBeDefined();
    expect(validate(settings({ look: { ...SETTINGS.look, logoUrl: 'http://x.invalid/l.png' } }), steps()).fields.logoUrl).toBeDefined();
    expect(validate(settings({ bookingUrl: 'rezervace' }), steps()).fields.bookingUrl).toBeDefined();
    expect(validate(settings({ testEmail: 'nope' }), steps()).fields.testEmail).toBeDefined();
    expect(validate(settings(), []).fields.steps).toBeDefined();
    expect(validate(settings(), [...steps(), ...steps().map((s) => ({ ...s, offsetDays: s.offsetDays + 1 })), ...steps().map((s) => ({ ...s, offsetDays: s.offsetDays + 2 })), ...steps().map((s) => ({ ...s, offsetDays: s.offsetDays + 3 })), { ...steps()[0]!, offsetDays: 100 }]).fields.steps).toBeDefined();
    expect(validate(settings(), [{ ...steps()[0]!, offsetDays: 400 }]).fields.steps).toBeDefined();
    expect(validate(settings(), steps(), [{ kind: 'on', subject: 'x', bodyHtml: '<p></p>' }]).fields['template.on']).toBeDefined();
    expect(validate(settings(), steps(), [{ kind: 'before', subject: ' ', bodyHtml: '<p>x</p>' }]).fields['template.before']).toBeDefined();
  });
});

describe('normalised', () => {
  it('turns blanks into none and trims', () => {
    const n = normalised(settings({ testEmail: '  ', bookingUrl: ' ', look: { ...SETTINGS.look, logoUrl: '', headerTitle: ' Klinika ' } }));
    expect(n.testEmail).toBeNull();
    expect(n.bookingUrl).toBeNull();
    expect(n.look.logoUrl).toBeNull();
    expect(n.look.headerTitle).toBe('Klinika');
  });
  it('knows own vs custom booking', () => {
    expect(bookingChoice(null)).toBe('own');
    expect(bookingChoice('https://x.invalid')).toBe('custom');
  });
  it('keeps the palettes valid hex', () => {
    for (const p of PALETTES) expect(Object.values(p.look).every((c) => /^#[0-9A-F]{6}$/.test(c))).toBe(true);
  });
});

describe('the three texts', () => {
  it('picks the text by the days and pretends the first reminder of a kind in the preview', () => {
    expect([-30, 0, 14].map(kindOf)).toEqual(['before', 'on', 'after']);
    expect(sampleOffset('before', [14, -7, -30])).toBe(-30);
    expect(sampleOffset('on', [-30, 14])).toBe(0);
    expect(sampleOffset('after', [-30])).toBe(14);
    const tpl = [{ kind: 'before' as const, subject: 'P', bodyHtml: '<p>p</p>' }, { kind: 'after' as const, subject: 'A', bodyHtml: '<p>a</p>' }];
    expect(withTemplateTexts([{ id: 'x', offsetDays: 21, enabled: true, subject: 'old', bodyHtml: 'old' }], tpl)[0]).toMatchObject({ subject: 'A', bodyHtml: '<p>a</p>' });
  });
});
