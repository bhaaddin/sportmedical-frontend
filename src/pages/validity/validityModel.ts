import { BookingApiError } from '../../api/apiError';
import type { ChipTone } from '../../components/ui';
import type { ClientFilterV2 } from '../../api/validityV2';

/* Pure words and rules of the Platnost prohlídek screens (no React, no requests). */

/** The server does not know the module yet (backend not deployed): one calm notice, never an error. */
export function isNotDeployed(error: unknown): boolean {
  return error instanceof BookingApiError && error.kind === 'notFound';
}

export const NOT_DEPLOYED_TITLE = 'Modul ještě není na serveru zapnutý';
export const NOT_DEPLOYED_TEXT = 'Připomínky platnosti prohlídek se objeví, jakmile se na server nasadí nová verze.';

export const STATUS_LABEL: Record<string, string> = {
  active: 'Čeká',
  waiting: 'Čeká',
  sent: 'Odesláno',
  booked: 'Objednán',
  bookedElsewhere: 'Objednaný jinde',
  examined: 'Absolvoval',
  unsubscribed: 'Odhlášen',
  noEmail: 'Bez e-mailu',
};

export const STATUS_TONE: Record<string, ChipTone> = {
  active: 'beige',
  waiting: 'beige',
  sent: 'blue',
  booked: 'green',
  bookedElsewhere: 'blue',
  examined: 'green',
  unsubscribed: 'grey',
  noEmail: 'red',
};

export const statusLabel = (status: string): string => STATUS_LABEL[status] ?? status;

export const FILTER_LABEL: Record<ClientFilterV2, string> = {
  all: 'Všichni',
  waiting: 'Čeká',
  sent: 'Bez reakce',
  booked: 'Objednaní',
  bookedElsewhere: 'Objednaní jinde',
  examined: 'Absolvovali',
  unsubscribed: 'Odhlášení',
  noEmail: 'Bez e-mailu',
};

export const HISTORY_LABEL: Record<string, string> = {
  imported: 'Načten z importu',
  updated: 'Údaje změněny importem',
  sent: 'Odeslána připomínka',
  clickedBook: 'Klikl na „Objednat se“',
  answerBooked: 'Odpověděl: termín už mám',
  answerExamined: 'Odpověděl: prohlídku jsem absolvoval/a',
  unsubscribed: 'Odhlášen z připomínek',
  deskBooked: 'Recepce: objednán',
  deskExamined: 'Recepce: absolvoval',
  reactivated: 'Připomínky znovu zapnuty',
  answerBookedHere: 'Odpověděl(a): termín u nás',
  answerBookedElsewhere: 'Odpověděl(a): termín jinde',
  verifyFailed: 'Termín u nás jsme nenašli – připomínky pokračují',
  elsewhereExamined: 'Prohlídka jinde – nová platnost',
  checkSent: 'Odeslán kontrolní e-mail',
  calendarBooked: 'Termín nalezen v kalendáři',
  failed: 'Odeslání se nepovedlo',
};

export const historyLabel = (kind: string): string => HISTORY_LABEL[kind] ?? kind;

const pad = (n: number) => String(n).padStart(2, '0');

/** `2026-12-24` or a full ISO instant -> `24. 12. 2026`; anything else is shown as it came. */
export function czDate(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match === null) return value;
  return `${Number(match[3])}. ${Number(match[2])}. ${match[1]}`;
}

export function czDateTime(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Today as `YYYY-MM-DD` in the person's own day. */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "30 dní před koncem platnosti", "v den konce platnosti", "14 dní po konci platnosti". */
export function offsetText(offsetDays: number): string {
  if (offsetDays === 0) return 'v den konce platnosti';
  const n = Math.abs(offsetDays);
  const unit = n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní';
  return offsetDays < 0 ? `${n} ${unit} před koncem platnosti` : `${n} ${unit} po konci platnosti`;
}

/** A short form for a list cell: "30 dní před koncem", "v den konce", "14 dní po konci" ("před 7 dní" would read as "7 days ago"). */
export function offsetShort(offsetDays: number): string {
  if (offsetDays === 0) return 'v den konce';
  const n = Math.abs(offsetDays);
  const unit = n === 1 ? 'den' : n >= 2 && n <= 4 ? 'dny' : 'dní';
  return `${n} ${unit} ${offsetDays < 0 ? 'před koncem' : 'po konci'}`;
}

/** The size of a count, with the right Czech noun ("1 řádek", "3 řádky", "5 řádků"). */
export function rowsWord(n: number): string {
  if (n === 1) return `${n} řádek`;
  return n >= 2 && n <= 4 ? `${n} řádky` : `${n} řádků`;
}
