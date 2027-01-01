/* The success screen: when, which činnost, where, what to bring - and one click for the next player. */
import type { ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { CheckCircleOutlined } from '@mui/icons-material';
import { ARCHIVO, BRAND, clinicDate } from '../../../components/public/brand';
import { LABEL_COLOR, Panel, SOFT_TEXT, ctaSx, ghostSx, longWhen } from '../../../components/public/kit';

export interface BookedInfo {
  startUtc: string;
  endUtc: string | null;
  date: string | null;
  startLocal: string | null;
  endLocal: string | null;
  calendarName: string | null;
  activityName: string | null;
  /** What to bring / what the činnost is, when the činnost carries it. */
  bring: string | null;
  /** Where the confirmation went; null when none was sent. */
  email?: string | null;
  /** The athlete's own link: registration, change, cancellation; null when the server gave none. */
  manageToken?: string | null;
  /** Whose order the place belongs to; absent on a legacy block token. */
  clubName?: string;
  /** Etapa 12: "1 200 Kč · hradí klub" / "bez ceny" for the chosen činnost; null on a legacy block token. */
  priceLine?: string | null;
}

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const hhmm = (time: string): string => time.slice(0, 5);

export function Booked({
  booked, title, next, bringTitle, addLabel, onAdd, calendarLine, emailLine = '', emailNextLine = '', calendar, priceLabel = 'Cena',
  registerLine = '', registerLabel = '', manageLabel = '',
}: {
  booked: BookedInfo; title: string; next: string; bringTitle: string; addLabel: string; onAdd: (() => void) | null;
  calendarLine: string;
  /** "Potvrzení posíláme na {email}."; an editable slot. */
  emailLine?: string;
  /** What the e-mail is for, when the link goes only there; an editable slot. */
  emailNextLine?: string;
  /** The "add to calendar" buttons (components/calendar/AddToCalendar). */
  calendar: ReactNode;
  /** The sentence and the buttons that lead on through the athlete's own link; editable slots. */
  registerLine?: string;
  registerLabel?: string;
  manageLabel?: string;
  /** The word before the price line ("Cena"); an editable slot. */
  priceLabel?: string;
}) {
  const priceLine = booked.priceLine ?? null;
  const when = booked.date !== null && booked.startLocal !== null
    ? `${capitalise(clinicDate(booked.date))} v ${hhmm(booked.startLocal)}${booked.endLocal !== null ? `–${hhmm(booked.endLocal)}` : ''}`
    : capitalise(longWhen(booked.startUtc));
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25, alignItems: 'center', textAlign: 'center', py: 3 }}>
      <CheckCircleOutlined sx={{ fontSize: 56, color: BRAND.accent }} aria-hidden />
      <Typography component="h1" sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 800, fontSize: 30, letterSpacing: '-0.03em' }}>{title}</Typography>
      <Typography data-testid="booked-when" sx={{ fontFamily: ARCHIVO, fontWeight: 700, fontSize: 20 }}>{when}</Typography>
      {(booked.activityName !== null || booked.calendarName !== null || priceLine !== null) && (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, fontSize: 16, color: SOFT_TEXT }}>
          {(booked.clubName ?? '') !== '' && <li data-testid="booked-club">Klub: {booked.clubName}</li>}
          {booked.activityName !== null && <li>Činnost: {booked.activityName}</li>}
          {priceLine !== null && <li data-testid="booked-price">{priceLabel}: {priceLine}</li>}
          {booked.calendarName !== null && <li>Místo: {booked.calendarName}</li>}
        </Box>
      )}
      {booked.bring !== null && (
        <Box sx={{ textAlign: 'left', maxWidth: 520, p: '12px 16px', bgcolor: BRAND.page, borderRadius: '12px' }}>
          <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{bringTitle}</Typography>
          <Typography sx={{ fontSize: 15, color: SOFT_TEXT, whiteSpace: 'pre-line' }}>{booked.bring}</Typography>
        </Box>
      )}
      {booked.email != null && emailLine !== '' && (
        <Typography data-testid="booked-email" sx={{ fontSize: 16, overflowWrap: 'anywhere' }}>{emailLine.replace('{email}', booked.email)}</Typography>
      )}
      {booked.email != null && booked.manageToken == null && emailNextLine !== '' && (
        <Typography data-testid="booked-email-next" sx={{ fontSize: 16, maxWidth: 520 }}>{emailNextLine}</Typography>
      )}
      {booked.manageToken != null && registerLabel !== '' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, alignItems: 'center', maxWidth: 520 }}>
          <Typography sx={{ fontSize: 16 }}>{registerLine}</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, justifyContent: 'center' }}>
            <Button variant="contained" href={`/rezervace/${encodeURIComponent(booked.manageToken)}/registrace`} sx={ctaSx(50)}>{registerLabel}</Button>
            <Button variant="outlined" href={`/rezervace/${encodeURIComponent(booked.manageToken)}`} sx={ghostSx(50)}>{manageLabel}</Button>
          </Box>
        </Box>
      )}
      <Typography sx={{ color: LABEL_COLOR }}>{next}</Typography>
      <Typography data-testid="booked-calendar-line" sx={{ color: SOFT_TEXT, fontSize: 15 }}>{calendarLine}</Typography>
      {calendar}
      {onAdd !== null && (
        <Button variant={booked.manageToken != null ? 'outlined' : 'contained'} onClick={onAdd} sx={booked.manageToken != null ? ghostSx(50) : ctaSx(50)}>{addLabel}</Button>
      )}
    </Box>
  );
}
