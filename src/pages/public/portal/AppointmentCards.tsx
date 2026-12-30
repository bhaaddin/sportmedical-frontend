/* The appointments of the portal: the next one large, the others as rows. */

import { Box, Button, Typography } from '@mui/material';
import type { PortalAppointment } from '../../../api/patientPortal';
import { AddToCalendar } from '../../../components/calendar/AddToCalendar';
import { BRAND } from '../../../components/public/brand';
import { FieldLabel, LABEL_COLOR, Panel, ctaSx, ghostSx, longWhen } from '../../../components/public/kit';
import { Headline, Pill, Quiet, linkSx } from './parts';
import {
  STATUS_LABELS, canStillCancel, canStillMove, clubNameOf, dateAndTime, daysAway, lengthText, patientPriceLine, portalEvent,
} from './portalText';

export interface AppointmentActions {
  onMove: (appointment: PortalAppointment) => void;
  onCancel: (appointment: PortalAppointment) => void;
}

/** The next visit, large: the one thing the patient opened the portal for. */
export function NextAppointmentCard({ appointment, address, own = true, onMove, onCancel }: AppointmentActions & { appointment: PortalAppointment; address: string; own?: boolean }) {
  const soon = daysAway(appointment.startUtc);
  const where = [lengthText(appointment), address].filter(Boolean).join(' · ');
  const movable = canStillMove(appointment);
  const cancellable = canStillCancel(appointment);

  return (
    <Panel labelledBy="next-appointment" sx={{ borderColor: BRAND.accentEdge, gap: 1.25 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <FieldLabel sx={{ color: '#A8560D' }}><span id="next-appointment">{own ? 'Váš příští termín' : 'Příští termín'}</span></FieldLabel>
        {soon !== null && <Pill tone="dark">{soon}</Pill>}
        <Box sx={{ flex: 1 }} />
        <Pill tone={appointment.status === 'Scheduled' ? 'accent' : 'ok'}>{STATUS_LABELS[appointment.status] ?? appointment.status}</Pill>
      </Box>
      <Headline>{longWhen(appointment.startUtc)}</Headline>
      <Typography sx={{ fontSize: 16, fontWeight: 600 }}>{appointment.activityName || 'Termín'}</Typography>
      {clubNameOf(appointment) !== '' && <Typography data-testid="club-line" sx={{ fontSize: 15 }}>Klub: {clubNameOf(appointment)}</Typography>}
      {where !== '' && <Quiet>{where}</Quiet>}
      <Typography data-testid="price-line" sx={{ fontSize: 15, fontWeight: 700 }}>{patientPriceLine(appointment)}</Typography>

      <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', mt: 0.5 }}>
        {movable && <Button variant="contained" onClick={() => onMove(appointment)} sx={ctaSx(46)}>Přesunout termín</Button>}
        <AddToCalendar event={portalEvent(appointment, address)} variant={movable ? 'outlined' : 'contained'} buttonSx={movable ? ghostSx(46) : ctaSx(46)} />
        {cancellable && <Button variant="outlined" onClick={() => onCancel(appointment)} sx={ghostSx(46)}>Zrušit termín</Button>}
      </Box>
      <Quiet>
        {cancellable && appointment.cancelUntilUtc !== null
          ? `${movable ? 'Změnit nebo zrušit' : 'Zrušit'} ho můžete do ${dateAndTime(appointment.cancelUntilUtc)}.`
          : 'Změnit nebo zrušit ho teď můžete jen telefonicky.'}
      </Quiet>
    </Panel>
  );
}

export function AppointmentRow({ appointment, past = false, onMove, onCancel }: Partial<AppointmentActions> & { appointment: PortalAppointment; past?: boolean }) {
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, py: 1.5, borderTop: `1px solid ${BRAND.line}`, '&:first-of-type': { borderTop: 'none' } }}>
      <Box aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', flex: '0 0 8px', mt: '8px', bgcolor: past ? '#C8C2B8' : BRAND.accent }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{appointment.activityName || 'Termín'}</Typography>
        <Typography sx={{ fontSize: 14, color: LABEL_COLOR }}>
          {longWhen(appointment.startUtc)}
          {!(past && appointment.status === 'Scheduled') && STATUS_LABELS[appointment.status] !== undefined ? ` · ${STATUS_LABELS[appointment.status].toLowerCase()}` : ''}
        </Typography>
        {clubNameOf(appointment) !== '' && <Typography data-testid="club-line" sx={{ fontSize: 14 }}>Klub: {clubNameOf(appointment)}</Typography>}
        <Typography data-testid="price-line" sx={{ fontSize: 14, fontWeight: 600 }}>{patientPriceLine(appointment)}</Typography>
        {!past && (
          <Box sx={{ display: 'flex', columnGap: 1, flexWrap: 'wrap', ml: -1, mt: 0.25 }}>
            {onMove !== undefined && canStillMove(appointment) && <Button size="small" onClick={() => onMove(appointment)} sx={linkSx}>Přesunout termín</Button>}
            <AddToCalendar event={portalEvent(appointment)} variant="text" size="small" compact buttonSx={linkSx} />
            {onCancel !== undefined && canStillCancel(appointment) && <Button size="small" onClick={() => onCancel(appointment)} sx={{ ...linkSx, color: LABEL_COLOR }}>Zrušit termín</Button>}
          </Box>
        )}
      </Box>
    </Box>
  );
}
