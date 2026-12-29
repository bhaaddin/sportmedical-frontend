/*
 * The window a click on a booking opens (the owner, 29. 12. 2026: the small table "sa mi nepáči" - after the "Detail termínu" of
 * his own planner): what it is, when, whose, what is missing, and the four things done with it. Everything else - arrival,
 * payment, documents, history - is in "Celý detail".
 *
 * Which facts it shows is the owner's `hoverFields` setting, as on the card under the mouse; the time, the length, the
 * patient, the telephone and the e-mail are always there ("nevyplněno" when the register has none). Cancelling asks for its reason right here instead of sending the desk to another window,
 * and a wrong e-mail or telephone is corrected right here too.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Box, Button, Dialog, IconButton, Link, Skeleton, Stack, Typography, type Theme } from '@mui/material';
import { usePermission } from '../../../auth/usePermission';
import { appointmentsApi } from '../../../api/appointments';
import { isTerminalStatus, type Appointment } from '../../../api/bookingContracts';
import { CancelQuestion } from '../../../components/booking/CancelQuestion';
import { ConfirmationAgain, confirmable } from '../../../components/booking/ConfirmationAgain';
import { ContactEdit, EDIT_CONTACTS } from '../../../components/patients/ContactEdit';
import { errorText } from '../../../components/booking/errorText';
import { GRID_TEXT } from '../../../components/booking/grid/gridText';
import { longDate } from '../../../components/booking/grid/periodTitle';
import { useAppointmentFacts } from '../../../components/booking/grid/useAppointmentFacts';
import { TONE_CSS } from '../../../components/ui';
import { formatPragueTime, pragueDateKey } from '../../../utils/time';
import { Icon } from '../Icons';
import type { BookingCardModel } from './boardModel';
import { calendarIconName } from './calendarIcon';

/** A second tap this soon is a double tap (a touch screen counts every tap as a first one). */
const SECOND_TAP_MS = 320;
/** Said elsewhere in the window: the line under the title, the heading, the pill, the line about the papers. */
const PLACED = ['activity', 'status', 'service', 'paperwork'];
const ORDER = ['club', 'patientName', 'phone', 'email', 'birthDate', 'registrationStatus', 'questionnaire', 'price'];
/** The desk writes and calls: a missing contact is a fact, not a blank. */
const CONTACTS = [
  { key: 'phone', label: 'Telefon', val: null, note: null },
  { key: 'email', label: 'E-mail', val: null, note: null },
];
const hrefOf = (key: string, val: string): string | null => (key === 'phone' ? `tel:${val.replace(/[^+\d]/g, '')}` : key === 'email' ? `mailto:${val}` : null);
const NOBODY = '00000000-0000-0000-0000-000000000000';
const place = (key: string): number => (ORDER.includes(key) ? ORDER.indexOf(key) : ORDER.length);

export interface BookingWindowProps {
  card: BookingCardModel;
  fields: readonly string[];
  onClose: () => void;
  onOpenDetail: () => void;
  /** Not given: this booking cannot be changed from here. */
  onChange?: () => void;
  /** Cancelled: what it was, when it could be read (for "Zpět"). */
  onCancelled: (was: Appointment | null) => void;
}

export default function BookingWindow({ card, fields, onClose, onOpenDetail, onChange, onCancelled }: BookingWindowProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const mayCancel = usePermission('bookings.cancel');
  const mayEdit = usePermission('patients.edit');
  const mayConfirm = usePermission('bookings.edit');
  const { appointment, calendar } = card;
  const calendarId = appointment.calendarId;
  const { rows, loading, unread } = useAppointmentFacts(appointment, calendar?.name, fields.length > 0 ? [...new Set(['patientName', 'phone', 'email', 'status', ...fields])] : fields);
  /* The first click of a double click opened this window; the second one lands wherever the window is by then - on "Zrušit" just as
     well - and still means "the detail". */
  const openedAt = useRef(0);
  useLayoutEffect(() => { openedAt.current = Date.now(); }, []);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  /** The address has just been corrected: the confirmation went to the old one. */
  const [corrected, setCorrected] = useState(false);
  const [reason, setReason] = useState('');
  const [tell, setTell] = useState(false);
  const cancel = useMutation({
    mutationFn: async (why: string) => {
      const was = await client.fetchQuery({ queryKey: ['appointment', calendarId, appointment.id], queryFn: () => appointmentsApi.get(calendarId!, appointment.id), retry: false }).catch(() => null);
      await appointmentsApi.cancel(calendarId!, appointment.id, why, tell);
      return was;
    },
    onSuccess: (was) => {
      void client.invalidateQueries({ queryKey: ['appointment', calendarId, appointment.id] });
      onCancelled(was);
    },
  });

  const of = (key: string): string | null => rows.find((r) => r.key === key)?.val ?? null;
  const minutes = Math.round((Date.parse(appointment.endUtc) - Date.parse(appointment.startUtc)) / 60_000);
  const papers = appointment.paperwork && rows.some((r) => r.key === 'paperwork') ? appointment.paperwork : null;
  const facts = [
    { key: 'time', label: 'Čas vyšetření', val: `${formatPragueTime(appointment.startUtc)} – ${formatPragueTime(appointment.endUtc)}`, note: null },
    { key: 'length', label: 'Délka', val: `${minutes} minut`, note: null },
    ...[...rows.filter((r) => !PLACED.includes(r.key)), ...(loading || unread ? [] : CONTACTS.filter((r) => of(r.key) === null))].sort((a, b) => place(a.key) - place(b.key)),
    ...(papers?.ready ? [{ key: 'papers', label: 'Podklady', val: of('paperwork'), note: null }] : []),
  ];
  const cancellable = mayCancel && calendarId !== null && !isTerminalStatus(appointment.status);
  /* The contacts belong to the patient's card; a booking without one has nowhere to keep them. */
  const editable = mayEdit && !loading && !unread && appointment.patientId !== '' && appointment.patientId !== NOBODY;
  const again = mayConfirm && calendarId !== null && confirmable(appointment) && !loading && of('email') !== null
    ? <ConfirmationAgain key={String(corrected)} calendarId={calendarId} appointmentId={appointment.id} email={of('email')!} {...(corrected ? { variant: 'contained', ask: 'E-mail je uložený. Poslat na něj potvrzení této rezervace?' } : {})} /> : null;
  const line = { borderColor: 'divider', px: { xs: 2, sm: 3.25 } } as const;

  return (
    <Dialog
      open
      onClose={() => { if (!cancel.isPending) onClose(); }}
      onClickCapture={(event) => {
        const since = Date.now() - openedAt.current;
        if (event.detail === 0 || since > (event.detail > 1 ? 700 : SECOND_TAP_MS)) return;
        event.preventDefault();
        event.stopPropagation();
        onOpenDetail();
      }}
      aria-labelledby="booking-window-title"
      slotProps={{
        paper: {
          'data-testid': 'appointment-summary',
          sx: (th: Theme) => ({
            width: 690, maxWidth: 'calc(100vw - 32px)', borderRadius: '18px', overflow: 'hidden', display: 'flex',
            backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${th.palette.primary.main} 13%, ${th.palette.background.paper}), ${th.palette.background.paper} 52%, color-mix(in srgb, ${th.palette.primary.main} 5%, ${th.palette.background.paper}))`,
            [th.breakpoints.down('sm')]: { width: '100%', maxWidth: '100%', maxHeight: '94dvh', m: 0, position: 'absolute', bottom: 0, borderRadius: '20px 20px 0 0' },
          }),
        } as object,
      }}
    >
      <Stack direction="row" sx={{ ...line, py: 2, gap: 2, alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid', borderBottomColor: 'divider', flexShrink: 0 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography id="booking-window-title" component="h2" sx={{ fontSize: { xs: 21, sm: 24 }, fontWeight: 700, lineHeight: 1.2 }}>Detail rezervace</Typography>
          <Typography sx={{ mt: 0.25, fontSize: 15, color: 'text.secondary', overflowWrap: 'anywhere' }}>{[of('patientName'), calendar?.name].filter(Boolean).join(', ')}</Typography>
        </Box>
        <IconButton aria-label={GRID_TEXT.close} onClick={onClose} disabled={cancel.isPending} sx={{ width: 44, height: 44, flexShrink: 0, border: '1px solid', borderColor: 'divider', borderRadius: '9px' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
        </IconButton>
      </Stack>

      <Box sx={{ ...line, py: { xs: 2.25, sm: 3 }, overflowY: 'auto' }}>
        <Stack direction="row" sx={{ gap: { xs: 1.75, sm: 2.5 }, alignItems: 'center' }}>
          <Box aria-hidden="true" sx={{ width: { xs: 62, sm: 76 }, height: { xs: 62, sm: 76 }, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: '17px', border: '1px solid', borderColor: 'primary.main', color: 'primary.main', bgcolor: 'action.selected', '& svg': { width: { xs: 34, sm: 42 }, height: { xs: 34, sm: 42 }, fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' } }}>
            <Icon name={calendarIconName(calendar?.name, appointment.activityName)} />
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography component="h3" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{appointment.activityName || card.activityName}</Typography>
            <Typography sx={{ mt: 0.5, fontSize: 15, color: 'text.secondary' }}>{longDate(pragueDateKey(appointment.startUtc))}</Typography>
          </Box>
          <Box sx={{ alignSelf: 'flex-start', flexShrink: 0, px: 1.5, py: 0.5, borderRadius: 99, border: '1px solid', borderColor: 'primary.main', color: 'primary.main', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>{of('status')}</Box>
        </Stack>

        {editing ? (
          <Box sx={{ mt: 3 }}>
            <ContactEdit patientId={appointment.patientId} email={of('email') ?? ''} phone={of('phone') ?? ''} onCancel={() => setEditing(false)} onSaved={(newEmail) => { setEditing(false); setCorrected(newEmail !== null); }} />
          </Box>
        ) : null}
        <Box component="dl" hidden={editing} sx={{ m: 0, mt: 3, display: editing ? 'none' : 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '18px 20px' }}>
          {facts.map((f) => (
            <Box key={f.key} sx={{ minWidth: 0 }}>
              <Typography component="dt" sx={{ fontSize: 14, color: 'text.secondary' }}>{f.label}</Typography>
              <Typography component="dd" sx={{ m: 0, mt: 0.25, fontSize: { xs: 17, sm: 19 }, fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}>
                {f.val === null ? <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>nevyplněno</Box> : hrefOf(f.key, f.val) ? <Link href={hrefOf(f.key, f.val)!} underline="hover">{f.val}</Link> : f.val}
                {f.note ? <Typography component="span" data-testid="price-caption" sx={{ display: 'block', fontSize: 13, color: 'text.secondary' }}>{f.note}</Typography> : null}
              </Typography>
            </Box>
          ))}
          {loading ? <Skeleton variant="rounded" height={46} aria-label="Načítám údaje pacienta" /> : null}
        </Box>
        {editing || asking ? null : (
          <Stack direction="row" sx={{ mt: 1, ml: -0.75, flexWrap: 'wrap', columnGap: 1.5, alignItems: 'flex-start' }}>
            {editable ? <Button size="small" onClick={() => setEditing(true)} sx={{ minHeight: 44 }}>{EDIT_CONTACTS}</Button> : null}
            {corrected ? null : again}
          </Stack>
        )}
        {corrected && !editing && !asking ? <Box sx={{ mt: 1 }}>{again}</Box> : null}

        {papers && !papers.ready && !asking && !editing ? (
          <Stack direction="row" sx={{ mt: 3, px: 2, py: 1, gap: 1.5, alignItems: 'center', justifyContent: 'space-between', border: '1px solid', borderColor: TONE_CSS.beige.line, bgcolor: TONE_CSS.beige.bg, borderRadius: '11px' }}>
            <Typography sx={{ fontSize: 15, lineHeight: 1.45 }}>
              <Box component="b" sx={{ color: TONE_CSS.beige.fg }}>Chybí podklady:</Box> {(of('paperwork') ?? '').replace(/chybí /g, '').replaceAll(' · ', ', ')}
            </Typography>
            <Button size="small" onClick={onOpenDetail} sx={{ flexShrink: 0, minHeight: 44, color: TONE_CSS.beige.fg }}>Doplnit</Button>
          </Stack>
        ) : null}
        {asking ? (
          <Box sx={{ mt: 3 }}>
            <CancelQuestion confirmLabel="Zrušit rezervaci" reason={reason} onReason={setReason} tellReason={tell} onTellReason={setTell} error={cancel.error ? errorText(cancel.error, t) : null} busy={cancel.isPending} onCancel={() => cancel.mutate(reason.trim())} onKeep={() => setAsking(false)} />
          </Box>
        ) : null}
      </Box>

      {asking || editing ? null : (
        <Box sx={{ ...line, py: 2, display: 'flex', flexWrap: 'wrap', gap: 1.25, flexShrink: 0, borderTop: '1px solid', borderTopColor: 'divider', '& .MuiButton-root': { minHeight: 46, fontSize: 15.5, flex: { xs: '1 1 40%', sm: '0 0 auto' } } }}>
          {cancellable ? <Button variant="outlined" color="error" onClick={() => setAsking(true)} sx={{ bgcolor: TONE_CSS.red.bg, color: TONE_CSS.red.fg, borderColor: TONE_CSS.red.line }}>Zrušit rezervaci</Button> : null}
          <Button variant="outlined" onClick={onOpenDetail} sx={{ ml: { sm: 'auto' } }}>Celý detail</Button>
          <Button variant="outlined" onClick={onClose} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>{GRID_TEXT.close}</Button>
          {onChange ? <Button variant="contained" onClick={onChange} sx={{ '&.MuiButton-root': { flexBasis: { xs: '100%', sm: 'auto' } }, order: { xs: -1, sm: 0 } }}>{GRID_TEXT.changeBooking}</Button> : null}
        </Box>
      )}
    </Dialog>
  );
}
