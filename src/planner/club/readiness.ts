/*
 * Words and counts of a club order's readiness, for the panel under the calendar and the window with the players (pure).
 */
import type { ClubOrderView } from '../../api/clubOrders';
import type { ClubReadiness, PaperworkRequestOutcome, PaperworkState, ReadinessActivity, ReadinessPlayer } from '../../api/clubReadiness';
import { dayOfWeekOf, formatPragueTime, pragueDateKey } from '../../utils/time';

export type PlayerState = 'missing' | 'toCheck' | 'ready';
export type Step = 'registration' | 'questionnaire' | 'report';
export const STEPS: readonly Step[] = ['registration', 'questionnaire', 'report'];

export const isMissing = (s: PaperworkState): boolean => s === 'missing' || s === 'expired';
export const missingSteps = (p: ReadinessPlayer): Step[] => STEPS.filter((s) => isMissing(p[s]));

export function playerState(p: ReadinessPlayer): PlayerState {
  if (missingSteps(p).length > 0) return 'missing';
  return p.ready ? 'ready' : 'toCheck';
}

/** The panel's figures of one činnost; `ready` is null while only the order itself is known. */
export interface ActivityFigures {
  activityId: string;
  name: string;
  seats: number;
  taken: number;
  ready: number | null;
  missing: number;
}

export const figuresOf = (a: ReadinessActivity): ActivityFigures => ({
  activityId: a.activityId,
  name: a.name,
  seats: a.seats,
  taken: a.players.length,
  ready: a.players.filter((p) => playerState(p) === 'ready').length,
  missing: a.players.filter((p) => playerState(p) === 'missing').length,
});

/** Until the players are read (or when they cannot be), the order's own numbers say how many places are taken. */
export function figuresFrom(readiness: ClubReadiness | undefined, orders: readonly ClubOrderView[]): ActivityFigures[] {
  if (readiness !== undefined) return readiness.activities.map(figuresOf);
  const byId = new Map<string, ActivityFigures>();
  for (const s of orders.flatMap((o) => o.activitySeats)) {
    const have = byId.get(s.activityId);
    byId.set(s.activityId, {
      activityId: s.activityId,
      name: s.activityName,
      seats: (have?.seats ?? 0) + s.seats,
      taken: (have?.taken ?? 0) + (s.registered ?? 0),
      ready: null,
      missing: 0,
    });
  }
  return [...byId.values()];
}

export const percentTaken = (f: Pick<ActivityFigures, 'seats' | 'taken'>): number =>
  f.seats > 0 ? Math.min(100, Math.round((f.taken / f.seats) * 100)) : 0;

const MONTHS = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];
const WEEKDAYS = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
const ON_WEEKDAYS = ['V neděli', 'V pondělí', 'V úterý', 'Ve středu', 'Ve čtvrtek', 'V pátek', 'V sobotu'];

/** "12. ledna" of a yyyy-MM-dd. */
export function dayWords(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d}. ${MONTHS[(m ?? 1) - 1]}`;
}
/** "12. ledna" of an instant. */
export const dayOf = (utc: string): string => dayWords(pragueDateKey(utc));
/** "út 12. ledna". */
export const shortDay = (utc: string): string => `${WEEKDAYS[dayOfWeekOf(pragueDateKey(utc))]} ${dayOf(utc)}`;
/** "8:00". */
export const hourOf = (utc: string): string => formatPragueTime(utc).replace(/^0/, '');
/** "V úterý 12. ledna v 10:00". */
export const visitWords = (utc: string): string => `${ON_WEEKDAYS[dayOfWeekOf(pragueDateKey(utc))]} ${dayOf(utc)} v ${hourOf(utc)}`;
/** "12. až 14. ledna 2027", "30. ledna až 2. února 2027". */
export function rangeWords(from: string, to: string): string {
  const year = to.slice(0, 4);
  if (from === to) return `${dayWords(from)} ${year}`;
  const start = from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))}.` : from.slice(0, 4) === year ? dayWords(from) : `${dayWords(from)} ${from.slice(0, 4)}`;
  return `${start} až ${dayWords(to)} ${year}`;
}

/** Dative: "jednomu hráči", "2 hráčům". */
export const toPlayers = (n: number): string => (n === 1 ? 'jednomu hráči' : `${n} hráčům`);

export const OUTCOME_TEXT: Record<Exclude<PaperworkRequestOutcome, 'Queued'>, string> = {
  NotFound: 'Termín už neplatí nebo prohlídka proběhla.',
  NothingMissing: 'Hráč mezitím všechno doplnil.',
  JustSent: 'E-mail hráči odešel před chvílí.',
  NoAddress: 'Hráč nemá zadaný e-mail.',
  NoLink: 'V Nastavení chybí adresa webu, e-mail by neměl kam odkázat.',
  Withheld: 'V Nastavení chybí údaj ordinace, který e-mail ukazuje.',
  SwitchedOff: 'Tento e-mail je v Nastavení vypnutý.',
  Failed: 'E-mail se nepodařilo odeslat. Zkuste to prosím znovu.',
};

/** What to say after writing to several players: how many it went to and why not to the rest. */
export function sentSummary(outcomes: readonly PaperworkRequestOutcome[]): { sent: number; problems: string[] } {
  const sent = outcomes.filter((o) => o === 'Queued').length;
  const counts = new Map<string, number>();
  for (const o of outcomes) if (o !== 'Queued') counts.set(OUTCOME_TEXT[o], (counts.get(OUTCOME_TEXT[o]) ?? 0) + 1);
  return { sent, problems: [...counts].map(([text, n]) => (n > 1 ? `${text} (${n}×)` : text)) };
}

/** One step of an order's way: what it is called once it is behind us, while it is running and before it starts. */
type PathStep = readonly [done: string, now: string, next: string];
const SENT: PathStep = ['Odesláno klubu', 'Odesláno klubu', 'Odesláno klubu'];
const FILLED: PathStep = ['Klub vyplnil', 'Klub vyplňuje', 'Klub vyplní'];
const ENTERED: PathStep = ['Objednávka zadána', 'Objednávka zadána', 'Objednávka zadána'];
const PLANNED: PathStep = ['Termíny naplánovány', 'Naplánujte termíny', 'Naplánování termínů'];
const AGREED: PathStep = ['Klub odsouhlasil', 'Klub odsouhlasuje', 'Klub odsouhlasí'];
const SIGNING: PathStep = ['Hráči se přihlašují', 'Hráči se přihlašují', 'Hráči se přihlašují'];
const VISITS: PathStep = ['Prohlídky', 'Prohlídky', 'Prohlídky'];

/**
 * The way of an order, one for each of the two kinds. An order the club fills in goes through its hands twice: it fills in
 * the numbers, the desk plans, and the club agrees to the terms. An order the desk took by phone or e-mail has neither step.
 */
export function orderPath(
  order: { status: string; createdBy: 'Staff' | 'Club'; agreementAwaited?: boolean; termsAgreedAtUtc?: string | null },
  firstDate: string | null,
  today: string,
): { text: string; state: 'done' | 'now' | 'next' }[] {
  const byClub = order.status === 'Invited' || order.createdBy === 'Club';
  const open = order.status === 'Invited' || order.status === 'Requested' || order.status === 'Confirmed';
  /* An order finished without the club's agreement must not claim it had one. */
  const agrees = byClub && (open || (order.termsAgreedAtUtc ?? null) !== null);
  const steps = [...(byClub ? [SENT, FILLED] : [ENTERED]), PLANNED, ...(agrees ? [AGREED] : []), SIGNING, VISITS];
  const running = order.status === 'Invited' ? FILLED
    : order.status === 'Requested' ? PLANNED
      : order.agreementAwaited === true ? AGREED
        : order.status === 'Confirmed' && (firstDate === null || firstDate > today) ? SIGNING : VISITS;
  const now = steps.indexOf(running);
  return steps.map((s, i) => (i < now ? { text: s[0], state: 'done' } : i === now ? { text: s[1], state: 'now' } : { text: s[2], state: 'next' }));
}
