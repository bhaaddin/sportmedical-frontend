/*
 * The e-mail a club gets with its link, as the server makes it: the design from Nastavení, E-maily klubům, with this club's
 * name, days, link and the message being typed. The same HTML goes out, so nothing is drawn here a second time. It opens
 * light, as in Nastavení; a reader whose mail program is dark sees the dark look, which the switch shows.
 */
import { Suspense, lazy, useState } from 'react';
import { Alert, Box, CircularProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { clubLinkEmailApi } from '../../../api/clubLinkEmail';
import type { ClubLinkEmail } from '../../../api/clubLinkEmail';
import { HtmlPreview } from '../../messages/HtmlPreview';
import { useDebounced } from '../dialog/useBlockCalculation';
import { clubEmailsReady } from './clubEmailsReady';

/* Its own chunk: the planner carries this file, and the list with the form is needed only while something is missing. */
const MissingByName = lazy(() => import('../../../pages/settings/validity/MissingDetails').then((m) => ({ default: m.MissingByName })));

/** Whose link: an order (with the status, because the e-mail follows it), or a reservation made without one. */
export type ClubLinkOf = { kind: 'order'; id: string; status: string } | { kind: 'reservation'; id: string };

export function useClubEmail(of: ClubLinkOf, message: string, enabled = true): UseQueryResult<ClubLinkEmail> {
  const text = useDebounced(message.trim(), 400);
  return useQuery({
    queryKey: ['club-link-email', of, text],
    queryFn: async () => {
      await clubEmailsReady();
      return of.kind === 'order' ? clubLinkEmailApi.preview(of.id, text) : clubLinkEmailApi.previewReservation(of.id, text);
    },
    placeholderData: keepPreviousData,
    staleTime: 0,
    retry: false,
    enabled,
  });
}

/** The frame allows no new windows, so with the base a click on a button in the e-mail does nothing instead of leaving it. */
const framed = (html: string, dark: boolean): string => html
  .replace(/<head[^>]*>/i, (head) => `${head}<base target="_blank"><style>:root{color-scheme:${dark ? 'dark' : 'light'}}</style>`)
  .replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, dark ? '@media all' : '@media not all');

/** The clinic details the e-mail still lacks; it cannot be sent before they are filled in. */
export function ClubEmailMissing({ mail }: { mail: UseQueryResult<ClubLinkEmail> }) {
  /* Once shown it stays, so that its open form is not closed by the answer that comes meanwhile. */
  const [needed, setNeeded] = useState(false);
  const missing = mail.data?.missingDetails ?? [];
  if (!needed && missing.length > 0) setNeeded(true);
  return needed ? <Suspense fallback={null}><MissingByName placeholders={missing} onSaved={() => void mail.refetch()} /></Suspense> : null;
}

export function ClubEmailFrame({ mail }: { mail: UseQueryResult<ClubLinkEmail> }) {
  const [dark, setDark] = useState(false);
  if (mail.isError) return <Alert severity="info" data-testid="club-email-refused">{mail.error instanceof Error ? mail.error.message : 'Náhled e-mailu se nepodařilo načíst.'}</Alert>;
  if (mail.data === undefined) return <Box sx={{ display: 'grid', placeItems: 'center', minHeight: 200 }}><CircularProgress size={28} aria-label="Načítám náhled e-mailu" /></Box>;
  return (
    <Stack spacing={1} data-testid="club-email-preview">
      <Stack direction="row" useFlexGap spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere', flex: '1 1 200px' }}>Předmět: <b>{mail.data.subject}</b></Typography>
        <ToggleButtonGroup exclusive size="small" value={dark ? 'dark' : 'light'} onChange={(_, v: string | null) => { if (v !== null) setDark(v === 'dark'); }} aria-label="Vzhled náhledu">
          <ToggleButton value="light" sx={{ minHeight: 44, px: 1.5, textTransform: 'none' }}>Světlý</ToggleButton>
          <ToggleButton value="dark" sx={{ minHeight: 44, px: 1.5, textTransform: 'none' }}>Tmavý</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <HtmlPreview html={framed(mail.data.bodyHtml, dark)} title="Náhled e-mailu pro klub" height="min(58vh, 560px)" dark={dark} />
    </Stack>
  );
}

/** Only to look at, for an order that has no link to send any more or not yet. */
export function ClubEmailPreview({ orderId, status }: { orderId: string; status: string }) {
  const mail = useClubEmail({ kind: 'order', id: orderId, status }, '');
  return <Stack spacing={1.5}><ClubEmailMissing mail={mail} /><ClubEmailFrame mail={mail} /></Stack>;
}

export default ClubEmailPreview;
