/* ══════════════════════════════════════════════════════════════
   PŘIPOMÍNKA PLATNOSTI PROHLÍDKY  (route: /pripominka/:token)

   The page a client reaches from the reminder e-mail. One big button to book, three quiet answers ("Termín už mám",
   "Prohlídku jsem absolvoval/a", "Nepřeji si další připomínky"). An answer is only ever given by an explicit click on
   this page - opening the link (a mail scanner does that) changes nothing. Unknown link: a friendly dead end.
   ══════════════════════════════════════════════════════════════ */
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import { CheckCircleOutlined } from '@mui/icons-material';
import { answerReminder, readReminder, ReminderLinkUnknownError, trackBooking } from '../../api/validityPublic';
import type { Reminder, ReminderAnswer } from '../../api/validityPublic';
import { usePageTitle } from '../../hooks/usePageTitle';
import PublicLayout from './PublicLayout';
import { ARCHIVO, BRAND } from '../../components/public/brand';
import { LABEL_COLOR, NoticeScreen, ctaSx, ghostSx } from '../../components/public/kit';

type Outcome = 'booked' | 'examined' | 'unsubscribed';

const STATUS_OUTCOME: Record<string, Outcome | undefined> = { booked: 'booked', examined: 'examined', unsubscribed: 'unsubscribed' };
const ANSWER_OUTCOME: Record<ReminderAnswer, Outcome> = { booked: 'booked', examined: 'examined', unsubscribe: 'unsubscribed' };

const CONFIRMATION: Record<Outcome, { title: string; text: string }> = {
  booked: { title: 'Děkujeme, zapsali jsme to', text: 'Další připomínky vám už posílat nebudeme.' },
  examined: { title: 'Děkujeme, zapsali jsme to', text: 'Novou připomínku vám pošleme, až se bude blížit konec platnosti nové prohlídky.' },
  unsubscribed: { title: 'Hotovo, připomínky už nepřijdou', text: 'Na tento e-mail vám další připomínky posílat nebudeme.' },
};

const ANSWERS: { answer: ReminderAnswer; label: string }[] = [
  { answer: 'booked', label: 'Termín už mám objednaný' },
  { answer: 'examined', label: 'Prohlídku jsem už absolvoval/a' },
  { answer: 'unsubscribe', label: 'Nepřeji si další připomínky' },
];

function Shell({ children }: { children: React.ReactNode }) {
  return <PublicLayout>{children}</PublicLayout>;
}

/** Only https addresses (http just for a local dev server) may become a link or a redirect. */
export function safeBookingUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.href;
    if (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return url.href;
    return null;
  } catch {
    return null;
  }
}

export default function ReminderAnswerPage() {
  usePageTitle('Platnost prohlídky');
  const { token = '' } = useParams();
  const [search] = useSearchParams();
  const viaBookButton = search.get('book') === '1';
  const [reminder, setReminder] = useState<Reminder | null>(null);
  const [load, setLoad] = useState<'loading' | 'ready' | 'unknown' | 'failed'>('loading');
  const [busy, setBusy] = useState<ReminderAnswer | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [complaint, setComplaint] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    readReminder(token).then(
      (found) => {
        if (!alive) return;
        setReminder(found);
        setOutcome(STATUS_OUTCOME[found.status] ?? null);
        setLoad('ready');
      },
      (error: unknown) => { if (alive) setLoad(error instanceof ReminderLinkUnknownError ? 'unknown' : 'failed'); },
    );
    return () => { alive = false; };
  }, [token]);

  const book = async (fallbackUrl: string) => {
    let target = fallbackUrl;
    try { target = safeBookingUrl(await trackBooking(token)) ?? fallbackUrl; } catch { /* the click is only counted; booking still opens */ }
    window.location.assign(target);
  };

  const give = async (answer: ReminderAnswer) => {
    setBusy(answer);
    setComplaint(null);
    try {
      await answerReminder(token, answer);
      setOutcome(ANSWER_OUTCOME[answer]);
    } catch (error) {
      if (error instanceof ReminderLinkUnknownError) setLoad('unknown');
      else setComplaint('Odpověď se nepodařilo odeslat. Zkuste to prosím znovu.');
    } finally {
      setBusy(null);
    }
  };

  if (load === 'loading') {
    return (
      <Shell>
        <NoticeScreen>
          <Box role="status" aria-label="Načítám" sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
        </NoticeScreen>
      </Shell>
    );
  }

  if (load === 'unknown') {
    return (
      <Shell>
        <NoticeScreen>
          <Alert severity="info" sx={{ borderRadius: 2 }} data-testid="reminder-unknown">
            Tento odkaz už není platný. Pokud se chcete objednat nebo se na něco zeptat, ozvěte se nám prosím přímo – kontakt najdete dole na stránce.
          </Alert>
        </NoticeScreen>
      </Shell>
    );
  }

  if (load === 'failed' || reminder === null) {
    return (
      <Shell>
        <NoticeScreen>
          <Alert severity="warning" sx={{ borderRadius: 2 }}>Stránku se teď nepodařilo načíst. Zkuste to prosím za chvíli.</Alert>
        </NoticeScreen>
      </Shell>
    );
  }

  const greeting = reminder.firstName.trim() !== '' ? `Dobrý den, ${reminder.firstName.trim()}` : 'Dobrý den';
  const confirmation = outcome !== null ? CONFIRMATION[outcome] : null;
  const bookingUrl = safeBookingUrl(reminder.bookingUrl);
  const showBooking = outcome !== 'unsubscribed' && bookingUrl !== null;

  return (
    <Shell>
      <NoticeScreen>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, alignItems: 'stretch' }}>
          <Box sx={{ textAlign: 'center' }}>
            <Typography sx={{ color: LABEL_COLOR, mb: 0.5 }}>{greeting}</Typography>
            <Typography component="h1" sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 800, fontSize: { xs: 26, md: 32 }, letterSpacing: '-0.03em' }}>
              Blíží se platnost vaší prohlídky
            </Typography>
            {reminder.clinicName !== '' ? <Typography sx={{ color: LABEL_COLOR, mt: 1 }}>{reminder.clinicName}</Typography> : null}
          </Box>

          {confirmation !== null ? (
            <Box role="status" data-testid="reminder-confirmation" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1, border: `1px solid ${BRAND.accentEdge}`, bgcolor: BRAND.accentWash, borderRadius: '12px', p: 3 }}>
              <CheckCircleOutlined sx={{ fontSize: 44, color: BRAND.accent }} aria-hidden />
              <Typography component="p" sx={{ fontWeight: 800, fontSize: 20, m: 0 }}>{confirmation.title}</Typography>
              <Typography sx={{ color: LABEL_COLOR }}>{confirmation.text}</Typography>
            </Box>
          ) : null}

          {showBooking ? (
            <Button
              component="a"
              href={bookingUrl ?? undefined}
              onClick={(event: React.MouseEvent) => { event.preventDefault(); if (bookingUrl !== null) void book(bookingUrl); }}
              variant="contained"
              sx={ctaSx(56)}
            >
              {viaBookButton ? 'Pokračovat k objednání' : 'Objednat se na prohlídku'}
            </Button>
          ) : null}

          {outcome === null ? (
            <Box component="section" aria-label="Jiná odpověď" sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              <Typography sx={{ color: LABEL_COLOR, textAlign: 'center', fontSize: 14 }}>Nebo nám dejte vědět:</Typography>
              {ANSWERS.map(({ answer, label }) => (
                <Button
                  key={answer}
                  variant="outlined"
                  disabled={busy !== null}
                  onClick={() => void give(answer)}
                  startIcon={busy === answer ? <CircularProgress size={18} color="inherit" /> : null}
                  sx={ghostSx(48)}
                >
                  {label}
                </Button>
              ))}
              {complaint !== null ? <Alert severity="warning" sx={{ borderRadius: 2 }}>{complaint}</Alert> : null}
            </Box>
          ) : null}

          {reminder.clinicPhone !== null && outcome === null ? (
            <Typography sx={{ color: LABEL_COLOR, textAlign: 'center', fontSize: 14 }}>
              Dotaz? Zavolejte nám: <a href={`tel:${reminder.clinicPhone.replace(/\s/g, '')}`} style={{ display: 'inline-block', padding: '14px 4px' }}>{reminder.clinicPhone}</a>
            </Typography>
          ) : null}
        </Box>
      </NoticeScreen>
    </Shell>
  );
}
