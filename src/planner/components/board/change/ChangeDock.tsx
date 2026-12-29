/*
 * The bottom of "Změnit rezervaci": what the booking was and what it will be, as two calendar leaves, the arrows to the
 * neighbouring free time, the way out that changes nothing, whether the patient hears about it, and the one button that writes. It is drawn at real size over
 * the page (the planner's stage is scaled), so it lives in a portal.
 */
import { useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, IconButton, Paper, Portal, Stack, Typography } from '@mui/material';
import { GRID_TEXT } from '../../../../components/booking/grid/gridText';
import { longDate } from '../../../../components/booking/grid/periodTitle';
import { rememberNotify, rememberedNotify } from '../../../../components/booking/grid/moveDrag';
import { formatPragueTime, parseDateOnly, pragueDateKey } from '../../../../utils/time';
import { Icon } from '../../Icons';

const monthName = (day: string): string => parseDateOnly(day).toLocaleDateString('cs-CZ', { month: 'long' });

export const LEAVE_TEXT = '✕ Neměnit, nechat jak je';

export interface DockSide {
  startUtc: string;
  endUtc: string;
  activity: string;
  calendar: string;
}

function Leaf({ day, old }: { day: string; old: boolean }) {
  return (
    <Box aria-hidden="true" sx={{ width: 64, flexShrink: 0, borderRadius: '10px', overflow: 'hidden', textAlign: 'center', border: '1px solid', borderColor: 'divider', opacity: old ? 0.7 : 1 }}>
      <Box sx={{ fontSize: 12, lineHeight: 1.7, bgcolor: old ? 'action.selected' : 'primary.main', color: old ? 'text.primary' : 'primary.contrastText' }}>{monthName(day)}</Box>
      <Box sx={{ fontSize: 26, fontWeight: 700, lineHeight: 1.45, textDecoration: old ? 'line-through' : 'none' }}>{Number(day.slice(8))}</Box>
    </Box>
  );
}

function Side({ title, side, old }: { title: string; side: DockSide; old: boolean }) {
  const day = pragueDateKey(side.startUtc);
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }} data-testid={old ? 'change-was' : 'change-will'}>
      <Leaf day={day} old={old} />
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.3 }}>{title} · {longDate(day, false).toLowerCase()}</Typography>
        <Typography sx={{ fontSize: old ? 16 : 20, fontWeight: old ? 500 : 700, lineHeight: 1.3, textDecoration: old ? 'line-through' : 'none', fontVariantNumeric: 'tabular-nums', color: old ? 'text.secondary' : 'primary.main' }}>
          {formatPragueTime(side.startUtc)}–{formatPragueTime(side.endUtc)}
        </Typography>
        <Typography sx={{ fontSize: 13, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{side.activity}</Typography>
        <Typography sx={{ fontSize: 12, color: 'text.secondary', lineHeight: 1.35 }}>{side.calendar}</Typography>
      </Box>
    </Stack>
  );
}

export function ChangeDock({
  was, will, mayTell, busy, error, onEarlier, onLater, onBack, onLeave, onConfirm,
}: {
  was: DockSide;
  will: DockSide;
  /** A time booked for nobody has nobody to tell. */
  mayTell: boolean;
  busy: boolean;
  error: string | null;
  onEarlier: (() => void) | null;
  onLater: (() => void) | null;
  /** Only the chosen place is dropped; the free places stay. */
  onBack: () => void;
  onLeave: () => void;
  onConfirm: (notify: boolean) => void;
}) {
  const [notify, setNotify] = useState(rememberedNotify);
  const arrow = { width: 44, height: 44, border: '1px solid', borderColor: 'divider', '& svg': { width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 2 } } as const;
  return (
    <Portal>
      <Paper
        role="region"
        aria-label="Změna rezervace"
        data-testid="change-dock"
        elevation={12}
        sx={{
          position: 'fixed', left: '50%', bottom: { xs: 8, md: 16 }, transform: 'translateX(-50%)', zIndex: (th) => th.zIndex.modal - 1,
          width: 'min(980px, calc(100vw - 16px))', maxHeight: '70dvh', overflowY: 'auto', p: { xs: 1.5, md: 2 },
          borderRadius: '14px', border: '1px solid', borderColor: 'primary.main',
        }}
      >
        {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={{ xs: 1.25, md: 2.5 }} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2.5 }} sx={{ minWidth: 0, flex: 1 }} aria-live="polite">
            <Side title="Bylo" side={was} old />
            <Side title="Bude" side={will} old={false} />
          </Stack>
          <Box sx={{ flexShrink: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <IconButton aria-label="Dřívější volný čas" title="Dřívější volný čas" disabled={busy || onEarlier === null} onClick={() => onEarlier?.()} sx={arrow}><Icon name="chevron-left" /></IconButton>
              <IconButton aria-label="Pozdější volný čas" title="Pozdější volný čas" disabled={busy || onLater === null} onClick={() => onLater?.()} sx={arrow}><Icon name="chevron-right" /></IconButton>
              <Button onClick={onBack} disabled={busy} sx={{ minHeight: 44, whiteSpace: 'nowrap' }}>Vybrat jiný čas</Button>
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1 }}>
              <Button variant="outlined" color="inherit" onClick={onLeave} disabled={busy} sx={{ minHeight: 44, flex: '1 0 auto', px: 2, whiteSpace: 'nowrap' }}>{LEAVE_TEXT}</Button>
              <Button
                variant="contained"
                /* the place is chosen: Enter confirms it, and the keyboard is where the change is */
                autoFocus
                disabled={busy}
                onClick={() => {
                  if (mayTell) rememberNotify(notify);
                  onConfirm(notify && mayTell);
                }}
                sx={{ minHeight: 44, flex: '1 0 auto', whiteSpace: 'nowrap' }}
              >
                Změnit rezervaci
              </Button>
            </Stack>
            {mayTell ? (
              <FormControlLabel
                control={<Checkbox checked={notify} disabled={busy} onChange={(event) => setNotify(event.target.checked)} />}
                label={GRID_TEXT.moveNotify}
                sx={{ minHeight: 44, mr: 0, '& .MuiFormControlLabel-label': { fontSize: 14 } }}
              />
            ) : null}
          </Box>
        </Stack>
      </Paper>
    </Portal>
  );
}
