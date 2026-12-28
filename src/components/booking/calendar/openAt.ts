/*
 * Working hours against one wanted time. Two questions, asked by the board and by the booking dialog:
 *   - which calendar is a marked time for, when several share the day (`calendarForRange`);
 *   - why a chosen time is not offered (`whyNotOffered`): outside the hours, into the break, or simply not free. The first two
 *     must never read as "somebody is there".
 * Whether a time is free stays the server's answer (6.1); this only picks and explains.
 */
import type { PreviewDay } from '../../../api/bookingContracts';
import { formatMinutes, parseTimeOfDay, type MinuteRange } from '../grid/timeRange';

type Hours = Pick<PreviewDay, 'isOpen' | 'startTime' | 'endTime' | 'breakStart' | 'breakEnd'>;

const overlaps = (a: MinuteRange, b: MinuteRange): boolean => a.start < b.end && b.start < a.end;

const span = (from: string | null, to: string | null): MinuteRange | null => {
  const start = parseTimeOfDay(from);
  const end = parseTimeOfDay(to);
  return start === null || end === null || end <= start ? null : { start, end };
};

const fits = (row: Hours, range: MinuteRange): boolean => {
  if (!row.isOpen) return false;
  const open = span(row.startTime, row.endTime);
  const pause = span(row.breakStart, row.breakEnd);
  return (open === null || (range.start >= open.start && range.end <= open.end)) && (pause === null || !overlaps(range, pause));
};

/**
 * The calendar a marked time belongs to: works then and has nothing there, else works then, else works that day, else the
 * first. An unknown day (not read yet) counts as a working one.
 */
export function calendarForRange<C extends { id: string }>(
  calendars: readonly C[],
  hoursOf: (calendarId: string) => Hours | undefined,
  taken: (calendarId: string) => boolean,
  range: MinuteRange,
): C | null {
  const rank = (c: C): number => {
    const row = hoursOf(c.id);
    if (row && !row.isOpen) return 3;
    if (row && !fits(row, range)) return 2;
    return taken(c.id) ? 1 : 0;
  };
  let best: C | null = null;
  let bestRank = Infinity;
  for (const c of calendars) {
    const r = rank(c);
    if (r < bestRank) {
      best = c;
      bestRank = r;
    }
  }
  return best;
}

/** The end of "V 10:00 se Prohlídka (30 min) nevejde - ...". */
export function whyNotOffered(rows: readonly Hours[], range: MinuteRange, calendar: string | null): string {
  const name = calendar ? `kalendář ${calendar}` : 'kalendář';
  const open = rows.filter((r) => r.isOpen).map((r) => ({ row: r, hours: span(r.startTime, r.endTime) })).filter((r): r is { row: Hours; hours: MinuteRange } => r.hours !== null);
  const within = open.find(({ hours }) => range.start >= hours.start && range.end <= hours.end);
  if (open.length > 0 && !within) {
    return `${name} má v tento den otevřeno ${open.map(({ hours }) => `${formatMinutes(hours.start)}–${formatMinutes(hours.end)}`).join(' a ')}.`;
  }
  const pause = within ? span(within.row.breakStart, within.row.breakEnd) : null;
  if (pause && overlaps(range, pause)) return `zasahuje do pauzy ${formatMinutes(pause.start)}–${formatMinutes(pause.end)}.`;
  return calendar ? `v kalendáři ${calendar} ten čas není volný.` : 'ten čas není volný.';
}
