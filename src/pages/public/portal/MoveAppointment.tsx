/*
 * Moving an appointment in the portal: a day, a time, and one button that says
 * exactly where it goes. The free times come from the server by the same rules
 * as the link in the appointment e-mail; it checks the chosen one once more.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Typography, useMediaQuery,
} from '@mui/material';
import { PortalRequestError, movePortalAppointment, portalFreeTimes } from '../../../api/patientPortal';
import type { PortalAppointment, PortalFreeTime } from '../../../api/patientPortal';
import { ARCHIVO, BRAND, clinicTime } from '../../../components/public/brand';
import { FieldLabel, LABEL_COLOR, ON_ORANGE, ctaSx, ghostSx, longWhen } from '../../../components/public/kit';
import { Quiet } from './parts';
import { pragueDay } from './portalText';

/** How far ahead one question to the server reaches; "Další dny" asks for the next stretch. */
const STRETCH_DAYS = 42;
/** Two rows of days at a time, so the hours stay in sight right under them. */
const DAYS_ON_PHONE = 8;
const DAYS_ON_WIDE = 14;

const plusDays = (iso: string, days: number): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const dayParts = (iso: string): { week: string; date: string } => {
  const noon = new Date(`${iso}T12:00:00Z`);
  return {
    week: noon.toLocaleDateString('cs-CZ', { weekday: 'short', timeZone: 'UTC' }),
    date: noon.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', timeZone: 'UTC' }),
  };
};

const optionSx = (chosen: boolean, dark: boolean) => ({
  border: `1px solid ${chosen ? 'transparent' : BRAND.line}`, borderRadius: '12px', cursor: 'pointer', fontFamily: 'inherit',
  bgcolor: chosen ? (dark ? BRAND.ink : BRAND.accent) : BRAND.paper, color: chosen ? (dark ? '#FFFFFF' : ON_ORANGE) : BRAND.text,
  '&:hover': chosen ? {} : { borderColor: BRAND.lineStrong, bgcolor: BRAND.page },
  '&:focus-visible': { outline: `3px solid ${BRAND.accent}`, outlineOffset: 2 },
} as const);

export default function MoveAppointment({ token, person, appointment, phone, onClose, onMoved }: {
  token: string;
  person: string | null;
  appointment: PortalAppointment;
  /** The clinic's telephone, for when nothing suits. */
  phone: string;
  onClose: () => void;
  onMoved: (startUtc: string) => void;
}) {
  const small = useMediaQuery('(max-width: 600px)');
  const [times, setTimes] = useState<PortalFreeTime[] | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [day, setDay] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);

  const read = useCallback(async (from: string, keep: PortalFreeTime[]): Promise<PortalFreeTime[] | null> => {
    const to = plusDays(from, STRETCH_DAYS - 1);
    try {
      const found = await portalFreeTimes(token, person, appointment.id, from, to);
      setTimes([...keep, ...found]);
      setUntil(to);
      return found;
    } catch (error) {
      setTimes(keep);
      // What was not read is asked for again by the same button.
      setUntil(plusDays(from, -1));
      setComplaint(error instanceof PortalRequestError ? error.message : 'Volné termíny se nepodařilo načíst.');
      return null;
    }
  }, [token, person, appointment.id]);

  useEffect(() => { void read(pragueDay(Date.now()), []); }, [read]);

  const days = useMemo(() => [...new Set((times ?? []).map((time) => pragueDay(time.startUtc)))], [times]);
  const size = small ? DAYS_ON_PHONE : DAYS_ON_WIDE;
  const daysShown = days.slice(page * size, (page + 1) * size);
  const shownDay = day ?? daysShown[0] ?? null;
  const ofDay = (times ?? []).filter((time) => pragueDay(time.startUtc) === shownDay);

  const turnTo = (next: number): void => { setPage(next); setDay(null); setStart(null); };
  const showLater = async (): Promise<void> => {
    if (until === null || times === null) return;
    setComplaint(null);
    if ((page + 1) * size < days.length) { turnTo(page + 1); return; }
    const found = await read(plusDays(until, 1), times);
    if (found === null) return;
    if (found.length === 0) setComplaint('V dalších týdnech zatím volný termín není.');
    // A part-filled page fills up first; only a full one gives way to the next.
    else if (daysShown.length === size) turnTo(page + 1);
  };

  const move = async (): Promise<void> => {
    if (start === null || busy) return;
    setBusy(true);
    setComplaint(null);
    try {
      await movePortalAppointment(token, person, appointment.id, start);
      onMoved(start);
    } catch (error) {
      setComplaint(error instanceof PortalRequestError ? error.message : 'Termín se nepodařilo přesunout.');
      setBusy(false);
      // Somebody else took it: what is still free is asked again.
      if (error instanceof PortalRequestError && error.status === 409) {
        turnTo(0);
        setTimes(null);
        void read(pragueDay(Date.now()), []);
      }
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" fullScreen={small} aria-labelledby="move-title">
      <DialogTitle id="move-title" sx={{ fontFamily: ARCHIVO, fontWeight: 800, pb: 0.5 }}>Přesunout termín</DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Quiet>Teď: {longWhen(appointment.startUtc)} · {appointment.activityName || 'Termín'}</Quiet>
        {complaint !== null && <Alert severity="warning">{complaint}</Alert>}

        {times === null ? (
          <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 2, color: LABEL_COLOR }}>
            <CircularProgress size={20} sx={{ color: BRAND.accent }} />
            <Typography sx={{ fontSize: 14 }}>Hledáme volné termíny…</Typography>
          </Box>
        ) : (
          <>
            {days.length === 0 && complaint === null && (
              <Typography sx={{ fontSize: 15 }}>
                {`V nejbližších týdnech není volný termín.${phone === '' ? '' : ` Zavolejte nám prosím na ${phone}.`}`}
              </Typography>
            )}
            {days.length > 0 && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <FieldLabel>Den</FieldLabel>
                <Box role="group" aria-label="Den" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 1 }}>
                  {daysShown.map((iso) => {
                    const chosen = iso === shownDay;
                    const { week, date } = dayParts(iso);
                    return (
                      <Box
                        key={iso}
                        component="button"
                        type="button"
                        aria-pressed={chosen}
                        onClick={() => { setDay(iso); setStart(null); }}
                        sx={{ ...optionSx(chosen, true), minHeight: 56, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Box component="span" sx={{ fontSize: 13 }}>{week}</Box>
                        <Box component="span" sx={{ fontFamily: ARCHIVO, fontWeight: 800, fontSize: 17, color: chosen ? BRAND.accent : 'inherit', whiteSpace: 'nowrap' }}>{date}</Box>
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            )}
            {ofDay.length > 0 && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <FieldLabel>Čas</FieldLabel>
                <Box role="group" aria-label="Čas" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: 1 }}>
                  {ofDay.map((time) => (
                    <Box
                      key={time.startUtc}
                      component="button"
                      type="button"
                      aria-pressed={time.startUtc === start}
                      onClick={() => setStart(time.startUtc)}
                      sx={{ ...optionSx(time.startUtc === start, false), minHeight: 46, fontSize: 16, fontWeight: 700 }}
                    >
                      {clinicTime(time.startUtc)}
                    </Box>
                  ))}
                </Box>
              </Box>
            )}
            {until !== null && (
              <Box sx={{ display: 'flex', gap: 1, ml: -1 }}>
                {page > 0 && <Button onClick={() => turnTo(page - 1)} sx={{ minHeight: 44, px: 1, color: '#A8560D' }}>Předchozí dny</Button>}
                <Button onClick={() => { void showLater(); }} sx={{ minHeight: 44, px: 1, color: '#A8560D' }}>Další dny</Button>
              </Box>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pt: 1.5, pb: 'max(16px, env(safe-area-inset-bottom))', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-start', borderTop: `1px solid ${BRAND.line}`, '& > :not(style) ~ :not(style)': { ml: 0 } }}>
        <Button variant="contained" disabled={start === null || busy} onClick={() => { void move(); }} sx={{ ...ctaSx(48), flex: { xs: '1 1 100%', sm: '0 1 auto' } }}>
          {busy ? 'Přesouvám…' : start === null ? 'Vyberte čas' : `Přesunout na ${dayParts(pragueDay(start)).week} ${dayParts(pragueDay(start)).date} v ${clinicTime(start)}`}
        </Button>
        <Button variant="outlined" disabled={busy} onClick={onClose} sx={{ ...ghostSx(48), flex: { xs: '1 1 100%', sm: '0 1 auto' } }}>Nechat původní</Button>
        <Typography sx={{ flexBasis: '100%', fontSize: 13, color: LABEL_COLOR }}>O změně vám pošleme e-mail.</Typography>
      </DialogActions>
    </Dialog>
  );
}
