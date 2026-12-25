import { FOLLOW_UP_DEFAULTS } from '../../../api/validity';
import type { EmailLook, FollowUp, ValiditySettings, ValidityStep, TemplateKind, ValidityTemplate } from '../../../api/validity';

/* Pure rules of the Platnost prohlídek settings screen: step offsets, defaults and what a save may carry. */

/** The text of one e-mail kind, which is all validation and the steps' copy need of a template. */
export type TemplateText = Pick<ValidityTemplate, 'kind' | 'subject' | 'bodyHtml'>;

export const MAX_STEPS = 8;
export const MIN_STEPS = 1;
export const MAX_OFFSET = 180;

export type Direction = 'before' | 'on' | 'after';

export function directionOf(offsetDays: number): Direction {
  return offsetDays < 0 ? 'before' : offsetDays > 0 ? 'after' : 'on';
}

/** The number a person types for an offset ("30" for -30 days). */
export const amountOf = (offsetDays: number): number => Math.abs(offsetDays);

export function offsetFrom(direction: Direction, amount: number): number {
  if (direction === 'on') return 0;
  const n = Math.max(1, Math.min(MAX_OFFSET, Math.round(amount) || 1));
  return direction === 'before' ? -n : n;
}

/** The offsets a new step tries first (a month before, a week before, the day, two weeks after, ...). */
// Before/after first, so the days field of a new step is open to type in ("v den konce platnosti" has no days).
const CANDIDATES = [-30, -7, 14, -14, -60, 30, -45, 60, 0];

export function nextFreeOffset(taken: readonly number[]): number {
  const free = CANDIDATES.find((c) => !taken.includes(c));
  if (free !== undefined) return free;
  for (let n = 1; n <= MAX_OFFSET; n += 1) if (!taken.includes(-n)) return -n;
  return 0;
}

export const DEFAULT_STEP_SUBJECT = 'Blíží se konec platnosti vaší prohlídky';
export const DEFAULT_STEP_BODY = '<p>{{klient.osloveni}},</p><p>dne {{prohlidka.platnost_do}} uplyne rok od vaší poslední prohlídky ({{prohlidka.datum}}). Objednejte se, ať máte vše včas v pořádku.</p><p>{{klinika.nazev}}</p>';

export function newStep(taken: readonly number[]): ValidityStep {
  return { id: null, offsetDays: nextFreeOffset(taken), enabled: true, subject: DEFAULT_STEP_SUBJECT, bodyHtml: DEFAULT_STEP_BODY };
}

export const sortedSteps = <T extends { offsetDays: number }>(steps: readonly T[]): T[] =>
  [...steps].sort((a, b) => a.offsetDays - b.offsetDays);

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (value: string): boolean => HEX.test(value);
const isHttps = (value: string): boolean => /^https:\/\/[^\s/$.?#][^\s]*$/i.test(value.trim());

export const isHttpsUrl = isHttps;

export type BookingChoice = 'own' | 'custom';
export const bookingChoice = (bookingUrl: string | null): BookingChoice => (bookingUrl === null ? 'own' : 'custom');

export interface Problems {
  /** Short messages keyed by field, shown under the field. */
  fields: Record<string, string>;
  /** Anything that stops a save. */
  any: boolean;
}

export function validate(settings: ValiditySettings, steps: readonly ValidityStep[], templates: readonly TemplateText[] = []): Problems {
  const fields: Record<string, string> = {};
  const add = (key: string, text: string) => { fields[key] = text; };

  if (!Number.isInteger(settings.defaultValidityMonths) || settings.defaultValidityMonths < 1 || settings.defaultValidityMonths > 60) {
    add('defaultValidityMonths', 'Zadejte 1 až 60 měsíců.');
  }
  settings.examTypes.forEach((row, i) => {
    if (row.name.trim() === '') add(`examType.${i}.name`, 'Doplňte název.');
    if (!Number.isInteger(row.validityMonths) || row.validityMonths < 1 || row.validityMonths > 60) add(`examType.${i}.months`, '1 až 60.');
  });
  if (!Number.isInteger(settings.sendFromHour) || settings.sendFromHour < 0 || settings.sendFromHour > 23) add('sendFromHour', '0 až 23.');
  if (!Number.isInteger(settings.sendToHour) || settings.sendToHour < 0 || settings.sendToHour > 23) add('sendToHour', '0 až 23.');
  if (fields.sendFromHour === undefined && fields.sendToHour === undefined && settings.sendFromHour >= settings.sendToHour) {
    add('sendToHour', 'Konec musí být později než začátek.');
  }
  if (!Number.isInteger(settings.dailyLimit) || settings.dailyLimit < 1 || settings.dailyLimit > 1000) add('dailyLimit', '1 až 1000 e-mailů.');
  if (settings.testEmail !== null && settings.testEmail.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.testEmail.trim())) {
    add('testEmail', 'Zadejte platný e-mail.');
  }
  if (settings.bookingUrl !== null && !isHttps(settings.bookingUrl)) add('bookingUrl', 'Zadejte celou adresu začínající https://');

  const follow = followUpOf(settings);
  const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
  if (!inRange(follow.verifyHereDays, 1, 90)) add('followUp.verifyHereDays', 'Zadejte 1 až 90 dní.');
  if (!inRange(follow.pauseElsewhereDays, 1, 180)) add('followUp.pauseElsewhereDays', 'Zadejte 1 až 180 dní.');
  if (!inRange(follow.elsewhereGraceDays, 0, 30)) add('followUp.elsewhereGraceDays', 'Zadejte 0 až 30 dní.');

  const look = settings.look;
  for (const key of ['brandColor', 'backgroundColor', 'textColor', 'buttonColor', 'buttonTextColor'] as const) {
    if (!isHex(look[key])) add(key, 'Barva ve tvaru #RRGGBB.');
  }
  if (look.logoUrl !== null && look.logoUrl.trim() !== '' && !isHttps(look.logoUrl)) add('logoUrl', 'Adresa loga musí začínat https://');

  if (steps.length < MIN_STEPS || steps.length > MAX_STEPS) add('steps', `Potřebujete ${MIN_STEPS} až ${MAX_STEPS} kroků.`);
  const offsets = steps.map((s) => s.offsetDays);
  if (new Set(offsets).size !== offsets.length) add('steps', 'Dva kroky nemohou přijít ve stejný den.');
  if (offsets.some((o) => o < -MAX_OFFSET || o > MAX_OFFSET)) add('steps', `Nejvýš ${MAX_OFFSET} dní před koncem platnosti nebo po něm.`);
  for (const tpl of templates) {
    if (tpl.subject.trim() === '' || tpl.bodyHtml.replace(/<[^>]*>/g, '').trim() === '') add(`template.${tpl.kind}`, `Text „${KIND_LABEL[tpl.kind]}“ potřebuje předmět i text.`);
  }

  return { fields, any: Object.keys(fields).length > 0 };
}

/** The timeouts after a client answers; settings saved before v2 have none and read as the defaults. */
export const followUpOf = (settings: Pick<ValiditySettings, 'followUp'>): FollowUp => settings.followUp ?? { ...FOLLOW_UP_DEFAULTS };

/** What the server gets: a blank logo or test e-mail is "none", a text field's stray spaces are gone. */
export function normalised(settings: ValiditySettings): ValiditySettings {
  const blank = (v: string | null): string | null => (v === null || v.trim() === '' ? null : v.trim());
  return {
    ...settings,
    followUp: followUpOf(settings),
    testEmail: blank(settings.testEmail),
    bookingUrl: blank(settings.bookingUrl),
    examTypes: settings.examTypes.map((r) => ({ ...r, name: r.name.trim() })),
    look: { ...settings.look, logoUrl: blank(settings.look.logoUrl), headerTitle: settings.look.headerTitle.trim(), bookButtonText: settings.look.bookButtonText.trim() },
  };
}

export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export type LookColorKey = 'brandColor' | 'backgroundColor' | 'textColor' | 'buttonColor' | 'buttonTextColor';

export const LOOK_COLORS: readonly { key: LookColorKey; label: string }[] = [
  { key: 'brandColor', label: 'Barva hlavičky' },
  { key: 'backgroundColor', label: 'Pozadí' },
  { key: 'textColor', label: 'Text' },
  { key: 'buttonColor', label: 'Tlačítko' },
  { key: 'buttonTextColor', label: 'Text tlačítka' },
];

/*
 * A few ready palettes for the e-mail (they are colours of an e-mail, not of this application). The clinic's own
 * current look is always one more choice ("Původní"), built from what the server sent, so no brand colour lives here.
 */
export const PALETTES: readonly { id: string; label: string; look: Pick<EmailLook, LookColorKey> }[] = [
  { id: 'navy', label: 'Námořní', look: { brandColor: '#1F3A5F', backgroundColor: '#F2F5F9', textColor: '#14202E', buttonColor: '#1F3A5F', buttonTextColor: '#FFFFFF' } },
  { id: 'graphite', label: 'Grafit', look: { brandColor: '#2B2F36', backgroundColor: '#F4F4F5', textColor: '#1A1C20', buttonColor: '#2B2F36', buttonTextColor: '#FFFFFF' } },
  { id: 'forest', label: 'Les', look: { brandColor: '#2E6B3A', backgroundColor: '#F2F6F2', textColor: '#17261B', buttonColor: '#2E6B3A', buttonTextColor: '#FFFFFF' } },
  { id: 'orange', label: 'Oranžová', look: { brandColor: '#C2570C', backgroundColor: '#FBF6F1', textColor: '#2A1B10', buttonColor: '#C2570C', buttonTextColor: '#FFFFFF' } },
  { id: 'wine', label: 'Víno', look: { brandColor: '#7A1F2B', backgroundColor: '#F8F3F3', textColor: '#26151A', buttonColor: '#7A1F2B', buttonTextColor: '#FFFFFF' } },
];

/* ── The three e-mail texts ───────────────────────────────────────── */

export const KIND_LABEL: Record<TemplateKind, string> = {
  before: 'Před koncem platnosti',
  on: 'V den konce platnosti',
  after: 'Po konci platnosti',
  check: 'Kontrola po pauze',
};

/** Which of the three texts a reminder that many days from the end of validity sends. */
export const kindOf = (offsetDays: number): TemplateKind => (offsetDays < 0 ? 'before' : offsetDays === 0 ? 'on' : 'after');

/** The days the preview of a kind pretends to be at: the first reminder of that kind, else a typical one. */
export function sampleOffset(kind: TemplateKind, offsets: readonly number[]): number {
  const own = [...offsets].sort((a, b) => a - b).find((o) => kindOf(o) === kind);
  return own ?? (kind === 'before' ? -30 : kind === 'on' ? 0 : kind === 'after' ? 14 : 30);
}

/** The steps as they are saved: each carries the text of its kind (the server still keeps a text per step). */
export function withTemplateTexts<T extends ValidityStep>(steps: readonly T[], templates: readonly TemplateText[]): T[] {
  return steps.map((step) => {
    const tpl = templates.find((t) => t.kind === kindOf(step.offsetDays));
    return tpl === undefined ? step : { ...step, subject: tpl.subject, bodyHtml: tpl.bodyHtml };
  });
}

/** A step without its text, for telling whether the timing of the reminders changed. */
export const timingOf = (steps: readonly ValidityStep[]) => sortedSteps(steps).map((s) => ({ id: s.id, offsetDays: s.offsetDays, enabled: s.enabled }));
