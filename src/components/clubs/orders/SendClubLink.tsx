/*
 * "Odeslat klubu e-mailem": sends the club the link it needs now - the order form while the order waits for the club, the
 * players' link once it is confirmed. The address comes from the club's card and can be changed; when the club has none, it
 * says so, because then the club would not hear about a confirmation, a change or a cancellation either.
 */
import { useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clubOrdersApi } from '../../../api/clubOrders';
import type { ClubOrderView } from '../../../api/clubOrders';
import { EmailTextField } from '../../ui/EmailTextField';
import { invalidateClubWorld } from '../clubWorld';
import { ClubMessageField } from './ClubMessageField';

export const SEND_CLUB_LINK = 'Odeslat klubu e-mailem';
export const NO_CLUB_EMAIL = 'Klub nemá zadaný žádný e-mail. Doplňte ho prosím, jinak se nedozví o potvrzení, změně ani zrušení objednávky.';

type Order = Pick<ClubOrderView, 'id' | 'status' | 'clubName' | 'clubEmails' | 'linksStale'>;

/** Only an order the club still has something to do with has a link to send. */
export const hasLinkToSend = (order: Pick<Order, 'status' | 'linksStale'>): boolean =>
  (order.status === 'Invited' || order.status === 'Confirmed') && order.linksStale !== true;

export function SendClubLink({ order: given, startOpen = false }: { order: Order; startOpen?: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(startOpen);
  const [typed, setTyped] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [message, setMessage] = useState('');
  const [remember, setRemember] = useState(true);

  /* An order from a list does not know the addresses, so it is asked for them. */
  const full = useQuery({
    queryKey: ['club-order', given.id],
    queryFn: () => clubOrdersApi.get(given.id),
    enabled: given.clubEmails === undefined && hasLinkToSend(given),
  });
  const order: Order = given.clubEmails === undefined ? full.data ?? given : given;
  /* What the last sending answered is newer than an order the parent only holds. */
  const [saved, setSaved] = useState<string[] | undefined>(undefined);
  const known = saved ?? order.clubEmails;
  const email = typed ?? known?.[0] ?? '';

  const send = useMutation({
    mutationFn: () => clubOrdersApi.sendLink(order.id, {
      email: email.trim(),
      ...(message.trim() !== '' ? { message: message.trim() } : {}),
      ...(known?.length === 0 && remember ? { remember: true } : {}),
    }),
    onSuccess: (answer) => {
      queryClient.setQueryData(['club-order', order.id], answer);
      setSaved(answer.clubEmails);
      void invalidateClubWorld(queryClient);
      setOpen(false);
      setMessage('');
    },
  });

  if (!hasLinkToSend(order)) return null;
  const invitation = order.status === 'Invited';

  return (
    <Stack spacing={1.5} data-testid="send-club-link">
      {known?.length === 0 ? <Alert severity="warning" data-testid="club-without-email">{NO_CLUB_EMAIL}</Alert> : null}
      {send.isSuccess && !open ? <Alert severity="success" data-testid="club-link-sent">{`E-mail pro klub ${order.clubName} odchází na ${email}.`}</Alert> : null}
      {open ? (
        <Stack spacing={1.5} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2.5 }}>
          <Typography variant="body2">
            {invitation
              ? <>Klub <b>{order.clubName}</b> dostane e-mail s tlačítkem „Vyplnit objednávku“.</>
              : <>Klub <b>{order.clubName}</b> dostane e-mail s termíny a s odkazem, který přepošle hráčům a rodičům.</>}
          </Typography>
          <EmailTextField size="small" fullWidth label="E-mail klubu" value={email} onChange={setTyped} onRefusedChange={setRefused} disabled={send.isPending} autoComplete="off" />
          {known?.length === 0 ? (
            <FormControlLabel
              control={<Checkbox checked={remember} onChange={(e) => setRemember(e.target.checked)} />}
              label="Uložit jako kontaktní e-mail klubu"
            />
          ) : null}
          <ClubMessageField value={message} onChange={setMessage} disabled={send.isPending} label="Vzkaz do e-mailu (nepovinné)" hint="Zobrazí se v e-mailu pro klub." testId="club-link-message" />
          {send.isError ? <Alert severity="error" data-testid="club-link-failure">{send.error instanceof Error ? send.error.message : 'E-mail se nepodařilo odeslat. Zkuste to prosím znovu.'}</Alert> : null}
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            {startOpen ? null : <Button variant="outlined" onClick={() => setOpen(false)} disabled={send.isPending} sx={{ minHeight: 44 }}>Zavřít</Button>}
            <Button variant="contained" onClick={() => send.mutate()} disabled={email.trim() === '' || refused || send.isPending} sx={{ minHeight: 44 }}>
              {send.isPending ? 'Odesílám…' : 'Odeslat e-mail'}
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Box>
          <Button variant={send.isSuccess ? 'outlined' : 'contained'} onClick={() => { send.reset(); setOpen(true); }} sx={{ minHeight: 44 }}>{send.isSuccess ? 'Odeslat znovu' : SEND_CLUB_LINK}</Button>
          {invitation ? null : (
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 0.5 }}>
              Po potvrzení objednávky odchází odkaz pro hráče klubu sám, pokud to máte zapnuté v Nastavení, E-maily klubům. Tlačítkem ho pošlete znovu nebo na jinou adresu.
            </Typography>
          )}
        </Box>
      )}
    </Stack>
  );
}

export default SendClubLink;
