/*
 * One client: who, where the reminders stand, what happened so far, and the four things the desk does by hand
 * ("Objednán", "Absolvoval prohlídku", "Odhlásit z připomínek", "Znovu zapnout"). Docked beside the list from 1024 px,
 * a drawer over it below (full screen on a phone). Each action is one click; the two that are hard to undo ask first.
 */
import { useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Drawer, IconButton, Stack, TextField, Typography,
} from '@mui/material';
import { Close } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { StatusChange } from '../../api/validity';
import { validityV2Api } from '../../api/validityV2';
import type { ClientDetailV2 as ClientDetail } from '../../api/validityV2';
import { errorText } from '../../components/booking/errorText';
import { SoftCard, StatusChip } from '../../components/ui';
import { useDevice } from '../../layout/useDevice';
import { MUTED_SX, TARGET_SX } from '../../ui/shelf';
import { czDate, czDateTime, historyLabel, offsetShort, statusLabel, STATUS_TONE, todayIso } from './validityModel';

export const shownStatus = (c: { status: string; lastSentAtUtc: string | null }): string =>
  c.status === 'active' ? (c.lastSentAtUtc !== null ? 'sent' : 'waiting') : c.status;

/** What the deadlines of a client who answered "termín mám" say, as short sentences (only the ones that are set). */
export function followUps(c: { verifyUntil: string | null; elsewhereDate: string | null; resumeOn: string | null }): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (c.verifyUntil !== null) lines.push({ label: 'Termín u nás', value: `Termín u nás ověříme do ${czDate(c.verifyUntil)}` });
  if (c.elsewhereDate !== null) lines.push({ label: 'Prohlídka jinde', value: `Prohlídka jinde ${czDate(c.elsewhereDate)}` });
  if (c.resumeOn !== null) lines.push({ label: 'Připomínky', value: `Připomínky obnovíme ${czDate(c.resumeOn)}` });
  return lines;
}

type Asking = null | 'examined' | 'unsubscribe' | 'reactivate';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ ...MUTED_SX, fontSize: 12, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>{label}</Typography>
      <Typography sx={{ overflowWrap: 'anywhere' }}>{children}</Typography>
    </Box>
  );
}

export function ClientDetailPanel({ clientId, docked, onClose }: { clientId: string; docked: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const device = useDevice();
  const phone = device === 'phone';
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<Asking>(null);
  const [examDate, setExamDate] = useState(todayIso());

  const query = useQuery({ queryKey: ['validity', 'client', clientId], queryFn: () => validityV2Api.client(clientId), retry: false });
  const client: ClientDetail | undefined = query.data;

  const change = useMutation({
    mutationFn: (body: StatusChange) => validityV2Api.setStatus(clientId, body),
    onSuccess: () => {
      setAsking(null);
      void queryClient.invalidateQueries({ queryKey: ['validity'] });
    },
  });
  const run = (body: StatusChange) => change.mutate(body);

  const status = client !== undefined ? shownStatus(client) : 'waiting';
  const unsubscribed = client?.status === 'unsubscribed';
  const canReactivate = client !== undefined && ['booked', 'bookedElsewhere', 'examined', 'unsubscribed'].includes(client.status);

  const head = (
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1.5, px: 2.5, py: 1.75, borderBottom: '1px solid', borderColor: 'divider', flexShrink: 0 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="h2" sx={{ fontSize: 18, fontWeight: 700, overflowWrap: 'anywhere' }}>{client?.fullName ?? 'Klient'}</Typography>
        {client !== undefined ? <StatusChip tone={STATUS_TONE[status] ?? 'grey'} size="sm">{statusLabel(status)}</StatusChip> : null}
      </Box>
      <IconButton aria-label="Zavřít detail" onClick={onClose} sx={{ width: 44, height: 44 }}><Close /></IconButton>
    </Stack>
  );

  const body = (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', p: 2.5, display: 'grid', gap: 2.5, alignContent: 'start' }}>
      {query.isPending ? <Typography sx={MUTED_SX}>Načítám…</Typography> : null}
      {query.isError ? (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => void query.refetch()} sx={TARGET_SX}>Zkusit znovu</Button>}>
          Klienta se nepodařilo načíst.
        </Alert>
      ) : null}
      {change.error != null ? <Alert severity="error">{errorText(change.error, t)}</Alert> : null}
      {client !== undefined ? (
        <>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <Fact label="E-mail">{client.email ?? 'Nemáme'}</Fact>
            <Fact label="Telefon">{client.phone ?? '—'}</Fact>
            <Fact label="Poslední prohlídka">{czDate(client.lastExamDate)}</Fact>
            <Fact label="Platí do">{czDate(client.dueDate)}</Fact>
            <Fact label="Druh prohlídky">{client.examType ?? '—'}</Fact>
            <Fact label="Další e-mail">
              {client.nextStep !== null ? `${czDate(client.nextStep.date)} (${offsetShort(client.nextStep.offsetDays)})` : '—'}
            </Fact>
            {followUps(client).map((line) => <Fact key={line.label} label={line.label}>{line.value}</Fact>)}
          </Box>

          <Box component="section" aria-label="Historie">
            <Typography component="h3" sx={{ fontSize: 15, fontWeight: 700, mb: 1 }}>Co se dělo</Typography>
            {client.history.length === 0 ? (
              <Typography sx={MUTED_SX}>Zatím nic.</Typography>
            ) : (
              <Box component="ol" data-testid="client-history" sx={{ m: 0, p: 0, listStyle: 'none', display: 'grid', gap: 1.25 }}>
                {client.history.map((h, i) => (
                  <Box component="li" key={`${h.atUtc}-${i}`} sx={{ display: 'grid', gridTemplateColumns: '10px minmax(0, 1fr)', gap: 1.25 }}>
                    <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main', mt: 0.9 }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600, fontSize: 14.5 }}>{historyLabel(h.kind)}</Typography>
                      {h.text !== '' ? <Typography sx={{ ...MUTED_SX, fontSize: 13.5, overflowWrap: 'anywhere' }}>{h.text}</Typography> : null}
                      <Typography sx={{ ...MUTED_SX, fontSize: 12.5 }}>{czDateTime(h.atUtc)}{h.actor !== null ? ` · ${h.actor}` : ''}</Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
          </Box>
        </>
      ) : null}
    </Box>
  );

  const btn = { sx: { ...TARGET_SX, minHeight: 44 }, disabled: change.isPending || client === undefined } as const;
  const foot = client !== undefined ? (
    <Stack direction={phone ? 'column' : 'row'} data-testid="client-actions" sx={{ gap: 1, p: 2, borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap', flexShrink: 0 }}>
      {!unsubscribed && client.status !== 'booked' && client.status !== 'bookedElsewhere' ? <Button variant="outlined" onClick={() => run({ status: 'booked' })} {...btn}>Objednán</Button> : null}
      {!unsubscribed ? <Button variant="outlined" onClick={() => { setExamDate(todayIso()); setAsking('examined'); }} {...btn}>Absolvoval prohlídku</Button> : null}
      {!unsubscribed ? <Button variant="outlined" color="error" onClick={() => setAsking('unsubscribe')} {...btn}>Odhlásit z připomínek</Button> : null}
      {canReactivate ? <Button variant="contained" onClick={() => (unsubscribed ? setAsking('reactivate') : run({ status: 'active' }))} {...btn}>Znovu zapnout</Button> : null}
    </Stack>
  ) : null;

  const dialogs = (
    <>
      <Dialog open={asking === 'examined'} onClose={() => setAsking(null)} fullWidth maxWidth="xs" aria-labelledby="exam-title">
        <DialogTitle id="exam-title">Absolvoval prohlídku</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>Od tohoto data se počítá nová platnost a připomínky začnou znovu.</DialogContentText>
          <TextField type="date" label="Datum prohlídky" value={examDate} onChange={(e) => setExamDate(e.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAsking(null)} sx={TARGET_SX}>Zrušit</Button>
          <Button variant="contained" disabled={examDate === '' || change.isPending} onClick={() => run({ status: 'examined', examDate })} sx={TARGET_SX}>Uložit</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={asking === 'unsubscribe'} onClose={() => setAsking(null)} fullWidth maxWidth="xs" aria-labelledby="unsub-title">
        <DialogTitle id="unsub-title">Odhlásit z připomínek?</DialogTitle>
        <DialogContent>
          <DialogContentText>Klientovi už nepřijde žádný další e-mail. Ani po novém importu se mu připomínky nezapnou samy.</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAsking(null)} sx={TARGET_SX}>Zrušit</Button>
          <Button variant="contained" color="error" disabled={change.isPending} onClick={() => run({ status: 'unsubscribed' })} sx={TARGET_SX}>Odhlásit</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={asking === 'reactivate'} onClose={() => setAsking(null)} fullWidth maxWidth="xs" aria-labelledby="react-title">
        <DialogTitle id="react-title">Znovu zapnout připomínky?</DialogTitle>
        <DialogContent>
          <DialogContentText>Klient se sám odhlásil. Zapněte mu je jen tehdy, když o to sám požádal.</DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setAsking(null)} sx={TARGET_SX}>Ne</Button>
          <Button variant="contained" disabled={change.isPending} onClick={() => run({ status: 'active', confirmUnsubscribed: true })} sx={TARGET_SX}>Zapnout</Button>
        </DialogActions>
      </Dialog>
    </>
  );

  return (
    <>
      {docked ? (
        <SoftCard
          component="aside"
          aria-label="Detail klienta"
          data-testid="client-panel"
          data-layout="docked"
          sx={{ p: 0, height: '100%', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        >
          {head}{body}{foot}
        </SoftCard>
      ) : (
        <Drawer
          anchor="right"
          open
          onClose={onClose}
          slotProps={{ paper: { sx: { width: phone ? '100%' : 520, maxWidth: '100%' }, 'data-testid': 'client-panel', 'data-layout': phone ? 'phone' : 'side' } as object }}
        >
          {head}{body}{foot}
        </Drawer>
      )}
      {dialogs}
    </>
  );
}
