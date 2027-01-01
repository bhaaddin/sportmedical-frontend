/*
 * "Odeslat klubu e-mailem": sends the club the link it needs now - the order form while the order waits for the club, the
 * players' link once it is confirmed. The address comes from the club's card and can be changed; when the club has none, it
 * says so, because then the club would not hear about a confirmation, a change or a cancellation either. An e-mail that shows
 * a clinic detail nobody has filled in cannot be sent; the missing ones are listed and can be filled in here.
 */
import { useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clubLinkEmailApi } from '../../../api/clubLinkEmail';
import type { ClubLinkInput } from '../../../api/clubLinkEmail';
import { clubOrdersApi } from '../../../api/clubOrders';
import type { ClubOrderView } from '../../../api/clubOrders';
import { usePermission } from '../../../auth/usePermission';
import { bookingEmailLink } from '../../../pages/settings/bookingEmails/bookingKinds';
import { EmailTextField } from '../../ui/EmailTextField';
import { invalidateClubWorld } from '../clubWorld';
import { ClubEmailFrame, ClubEmailMissing, useClubEmail } from './ClubEmailPreview';
import type { ClubLinkOf } from './ClubEmailPreview';
import { clubEmailsReady } from './clubEmailsReady';
import { ClubMessageField } from './ClubMessageField';

export const SEND_CLUB_LINK = 'Odeslat klubu e-mailem';
export const NO_CLUB_EMAIL = 'Klub nemá zadaný žádný e-mail. Doplňte ho prosím, jinak se nedozví o potvrzení, změně ani zrušení objednávky.';

type Order = Pick<ClubOrderView, 'id' | 'status' | 'clubName' | 'clubEmails' | 'linksStale'>;

/** Only an order the club still has something to do with has a link to send. */
export const hasLinkToSend = (order: Pick<Order, 'status' | 'linksStale'>): boolean =>
  (order.status === 'Invited' || order.status === 'Confirmed') && order.linksStale !== true;

interface Shown { startOpen?: boolean; startPreview?: boolean }

export function SendClubLink({ order: given, ...shown }: { order: Order } & Shown) {
  const queryClient = useQueryClient();
  /* An order from a list does not know the addresses, so it is asked for them. */
  const full = useQuery({
    queryKey: ['club-order', given.id],
    queryFn: () => clubOrdersApi.get(given.id),
    enabled: given.clubEmails === undefined && hasLinkToSend(given),
  });
  const order: Order = given.clubEmails === undefined ? full.data ?? given : given;

  const send = async (input: ClubLinkInput) => {
    const answer = await clubLinkEmailApi.send(order.id, input);
    queryClient.setQueryData(['club-order', order.id], answer);
    return answer.clubEmails;
  };

  if (!hasLinkToSend(order)) return null;
  return <LinkSender of={{ kind: 'order', id: order.id, status: order.status }} clubName={order.clubName} emails={order.clubEmails} send={send} {...shown} />;
}

/** The players' link of a reservation made without an order (a block, or an older reservation), in the same e-mail. */
export function SendReservationLink({ id, clubName, email }: { id: string; clubName: string; email: string }) {
  const send = async (input: ClubLinkInput) => {
    await clubLinkEmailApi.sendReservation(id, input);
    return [input.email];
  };
  return <LinkSender of={{ kind: 'reservation', id }} clubName={clubName} emails={email === '' ? [] : [email]} send={send} />;
}

function LinkSender({ of, clubName, emails, send: sendLink, startOpen = false, startPreview = false }: {
  of: ClubLinkOf; clubName: string; emails: string[] | undefined; send: (input: ClubLinkInput) => Promise<string[] | undefined>;
} & Shown) {
  const queryClient = useQueryClient();
  const mayDesign = usePermission('communication.manage');
  const [open, setOpen] = useState(startOpen || startPreview);
  const [preview, setPreview] = useState(startPreview);
  const [typed, setTyped] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const [message, setMessage] = useState('');
  const [remember, setRemember] = useState(true);
  /* What the last sending answered is newer than an order the parent only holds. */
  const [saved, setSaved] = useState<string[] | undefined>(undefined);
  const known = saved ?? emails;
  const email = typed ?? known?.[0] ?? '';
  const mail = useClubEmail(of, message, open);
  const incomplete = (mail.data?.missingDetails.length ?? 0) > 0;

  const send = useMutation({
    mutationFn: async () => {
      await clubEmailsReady();
      return sendLink({
        email: email.trim(),
        ...(message.trim() !== '' ? { message: message.trim() } : {}),
        ...(known?.length === 0 && remember ? { remember: true } : {}),
      });
    },
    onSuccess: (answer) => {
      setSaved(answer);
      void invalidateClubWorld(queryClient);
      setOpen(false);
      setMessage('');
    },
  });

  const invitation = of.kind === 'order' && of.status === 'Invited';
  const both = preview && open;

  return (
    /* The planner's stylesheet makes everything border-box, which would flatten the fields. */
    <Box sx={{ containerType: 'inline-size', '& .MuiInputBase-input': { boxSizing: 'content-box' } }}>
    {open ? <Box sx={{ mb: 1.5, '&:empty': { display: 'none' } }}><ClubEmailMissing mail={mail} /></Box> : null}
    <Box sx={both ? { display: 'grid', gap: 2, alignItems: 'start', gridTemplateColumns: 'minmax(0, 1fr)', '@container (min-width: 760px)': { gridTemplateColumns: 'minmax(0, 1fr) 320px' } } : undefined}>
    {both ? <ClubEmailFrame mail={mail} /> : null}
    <Stack spacing={1.5} data-testid="send-club-link">
      {known?.length === 0 ? <Alert severity="warning" data-testid="club-without-email">{NO_CLUB_EMAIL}</Alert> : null}
      {send.isSuccess && !open ? <Alert severity="success" data-testid="club-link-sent">{`E-mail pro klub ${clubName} odchází na ${email}.`}</Alert> : null}
      {open ? (
        <Stack spacing={1.5} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2.5 }}>
          <Typography variant="body2">
            {invitation
              ? <>Klub <b>{clubName}</b> dostane e-mail s tlačítkem „Vyplnit objednávku“.</>
              : <>Klub <b>{clubName}</b> dostane e-mail s termíny a s odkazem, který přepošle hráčům a rodičům.</>}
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
          <Stack direction="row" useFlexGap spacing={1} sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            {/* A tab of its own, so what is written here stays. */}
            {mayDesign ? <Button variant="text" component="a" href={bookingEmailLink(invitation ? 'clubInvite' : 'clubBooked')} target="_blank" rel="noopener" sx={{ minHeight: 44 }}>Upravit šablonu</Button> : null}
            {startPreview ? null : <Button variant="text" onClick={() => setPreview(!preview)} sx={{ minHeight: 44 }}>{preview ? 'Skrýt náhled' : 'Zobrazit náhled'}</Button>}
            {startOpen || startPreview ? null : <Button variant="outlined" onClick={() => setOpen(false)} disabled={send.isPending} sx={{ minHeight: 44 }}>Zavřít</Button>}
            <Button variant="contained" onClick={() => send.mutate()} disabled={email.trim() === '' || refused || incomplete || send.isPending} sx={{ minHeight: 44 }}>
              {send.isPending ? 'Odesílám…' : 'Odeslat e-mail'}
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Box>
          <Button variant={send.isSuccess ? 'outlined' : 'contained'} onClick={() => { send.reset(); setOpen(true); }} sx={{ minHeight: 44 }}>{send.isSuccess ? 'Odeslat znovu' : SEND_CLUB_LINK}</Button>
          {of.kind === 'reservation' || invitation ? null : (
            <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 0.5 }}>
              Po potvrzení objednávky odchází odkaz pro hráče klubu sám, pokud to máte zapnuté v Nastavení, E-maily klubům. Tlačítkem ho pošlete znovu nebo na jinou adresu.
            </Typography>
          )}
        </Box>
      )}
    </Stack>
    </Box>
    </Box>
  );
}

export default SendClubLink;
