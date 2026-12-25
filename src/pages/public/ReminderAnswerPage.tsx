/* ══════════════════════════════════════════════════════════════
   PŘIPOMÍNKA PLATNOSTI PROHLÍDKY  (route: /pripominka/:token)

   The page a client reaches from the reminder e-mail. One big button to book, three quiet answers ("Termín už mám",
   "Prohlídku jsem absolvoval/a", "Nepřeji si další připomínky"). An answer is only ever given by an explicit click on
   this page - opening the link (a mail scanner does that) changes nothing. Unknown link: a friendly dead end.
   ══════════════════════════════════════════════════════════════ */
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import { CheckCircleOutlined } from '@mui/icons-material';
import { answerReminder, readReminder, ReminderLinkUnknownError, trackBooking } from '../../api/validityPublic';
import type { Reminder, ReminderAnswer, ReminderWhere } from '../../api/validityPublic';
import { usePageTitle } from '../../hooks/usePageTitle';
import PublicLayout from './PublicLayout';
import { ARCHIVO, BRAND } from '../../components/public/brand';
import { LABEL_COLOR, NoticeScreen, ctaSx, ghostSx } from '../../components/public/kit';

type Outcome = 'bookedHere' | 'bookedElsewhereDate' | 'bookedElsewhereNoDate' | 'bookedElsewhere' | 'examined' | 'unsubscribed';

/** What a page that is opened again (the client already answered) knows: only the status, not the detail. */
const STATUS_OUTCOME: Record<string, Outcome | undefined> = {
  booked: 'bookedHere',
  bookedElsewhere: 'bookedElsewhere',
  examined: 'examined',
  unsubscribed: 'unsubscribed',
};

const CONFIRMATION: Record<Outcome, { title: string; text: string }> = {
  bookedHere: { title: 'Zapsali jsme to', text: 'Děkujeme. Termín si ověříme v našem kalendáři – další připomínky vám neposíláme.' },
  bookedElsewhereDate: { title: 'Zapsali jsme to', text: 'Děkujeme. Ozveme se až před koncem platnosti nové prohlídky.' },
  bookedElsewhereNoDate: { title: 'Zapsali jsme to', text: 'Děkujeme. Připomínky na čas pozastavíme a pak se jednou zeptáme, jestli prohlídka proběhla.' },
  bookedElsewhere: { title: 'Zapsali jsme to', text: 'Děkujeme. Odpověď máme zapsanou, připomínky nyní neposíláme.' },
  examined: { title: 'Děkujeme, zapsali jsme to', text: 'Novou připomínku vám pošleme, až se bude blížit konec platnosti nové prohlídky.' },
  unsubscribed: { title: 'Hotovo, připomínky už nepřijdou', text: 'Na tento e-mail vám další připomínky posílat nebudeme.' },
};

type Step = 'choose' | 'booked' | 'examined';
const PRESELECT: Record<string, Step | 'unsubscribe' | undefined> = { booked: 'booked', examined: 'examined', unsubscribe: 'unsubscribe' };

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayIso = () => isoDay(new Date());
const yearBackIso = () => { const d = new Date(); d.setDate(d.getDate() - 365); return isoDay(d); };
const yearAheadIso = () => { const d = new Date(); d.setDate(d.getDate() + 365); return isoDay(d); };

const examinedLabel = (gender: Reminder['gender']) => (gender === 'F' ? 'Prohlídku jsem už absolvovala' : gender === 'M' ? 'Prohlídku jsem už absolvoval' : 'Prohlídku jsem už absolvoval/a');

const choiceSx = (selected: boolean) => ({
  ...(ghostSx(56) as object),
  flex: 1,
  fontWeight: 700,
  fontSize: 16,
  ...(selected ? { borderColor: BRAND.accent, bgcolor: BRAND.accentWash, boxShadow: `inset 0 0 0 1px ${BRAND.accent}`, '&:hover': { borderColor: BRAND.accent, bgcolor: BRAND.accentWash } } : {}),
});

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
  const [step, setStep] = useState<Step>('choose');
  const [where, setWhere] = useState<ReminderWhere | null>(null);
  const [date, setDate] = useState('');
  const [preselected, setPreselected] = useState<ReminderAnswer | null>(null);
  const focusRef = useRef<HTMLElement | null>(null);
  const requested = PRESELECT[search.get('odpoved') ?? ''];
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [complaint, setComplaint] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    readReminder(token).then(
      (found) => {
        if (!alive) return;
        setReminder(found);
        const already = STATUS_OUTCOME[found.status] ?? null;
        setOutcome(already);
        if (already === null && requested !== undefined) {
          // The link only PRESELECTS: nothing is sent until the person confirms (mail scanners open links).
          if (requested === 'unsubscribe') setPreselected('unsubscribe');
          else { setStep(requested); if (requested === 'examined') setDate(todayIso()); }
        }
        setLoad('ready');
      },
      (error: unknown) => { if (alive) setLoad(error instanceof ReminderLinkUnknownError ? 'unknown' : 'failed'); },
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (load !== 'ready') return;
    const el = focusRef.current;
    if (el === null) return;
    el.scrollIntoView?.({ block: 'center' });
    el.focus({ preventScroll: true });
  }, [load, step]);

  const book = async (fallbackUrl: string) => {
    let target = fallbackUrl;
    try { target = safeBookingUrl(await trackBooking(token)) ?? fallbackUrl; } catch { /* the click is only counted; booking still opens */ }
    window.location.assign(target);
  };

  const give = async (answer: ReminderAnswer, detail: { where?: ReminderWhere; date?: string } = {}, done?: Outcome) => {
    setBusy(answer);
    setComplaint(null);
    try {
      await answerReminder(token, answer, detail);
      setOutcome(done ?? (answer === 'unsubscribe' ? 'unsubscribed' : answer === 'examined' ? 'examined' : 'bookedHere'));
    } catch (error) {
      if (error instanceof ReminderLinkUnknownError) setLoad('unknown');
      else setComplaint('Odpověď se nepodařilo odeslat. Zkuste to prosím znovu.');
    } finally {
      setBusy(null);
    }
  };

  const confirmBooked = () => {
    if (where === 'here') return give('booked', { where: 'here' }, 'bookedHere');
    const withDate = date !== '';
    return give('booked', withDate ? { where: 'elsewhere', date } : { where: 'elsewhere' }, withDate ? 'bookedElsewhereDate' : 'bookedElsewhereNoDate');
  };
  const goBack = () => { setStep('choose'); setWhere(null); setDate(''); setComplaint(null); setPreselected(null); };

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

          {outcome === null && step === 'choose' ? (
            <Box component="section" aria-label="Jiná odpověď" sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              <Typography sx={{ color: LABEL_COLOR, textAlign: 'center', fontSize: 14 }}>Nebo nám dejte vědět:</Typography>
              <Button variant="outlined" disabled={busy !== null} onClick={() => setStep('booked')} sx={ghostSx(48)}>Termín už mám objednaný</Button>
              <Button variant="outlined" disabled={busy !== null} onClick={() => { setDate(todayIso()); setStep('examined'); }} sx={ghostSx(48)}>{examinedLabel(reminder.gender)}</Button>
              <Button
                variant="outlined"
                disabled={busy !== null}
                onClick={() => void give('unsubscribe')}
                startIcon={busy === 'unsubscribe' ? <CircularProgress size={18} color="inherit" /> : null}
                ref={preselected === 'unsubscribe' ? (el: HTMLButtonElement | null) => { focusRef.current = el; } : undefined}
                sx={{ ...(ghostSx(48) as object), ...(preselected === 'unsubscribe' ? { borderColor: BRAND.accent, bgcolor: BRAND.accentWash } : {}) }}
              >
                Nepřeji si další připomínky
              </Button>
              {complaint !== null ? <Alert severity="warning" sx={{ borderRadius: 2 }}>{complaint}</Alert> : null}
            </Box>
          ) : null}

          {outcome === null && step === 'booked' ? (
            <Box component="section" aria-labelledby="where-title" data-testid="step-booked" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Typography id="where-title" component="h2" tabIndex={-1} ref={(el: HTMLHeadingElement | null) => { focusRef.current = el; }} sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 800, fontSize: 20, textAlign: 'center', '&:focus, &:focus-visible': { outline: 'none', boxShadow: 'none' } }}>Kde máte termín?</Typography>
              <Box role="group" aria-labelledby="where-title" sx={{ display: 'flex', gap: 1.25 }}>
                <Button variant="outlined" aria-pressed={where === 'here'} disabled={busy !== null} onClick={() => setWhere('here')} sx={choiceSx(where === 'here')}>U vás</Button>
                <Button variant="outlined" aria-pressed={where === 'elsewhere'} disabled={busy !== null} onClick={() => setWhere('elsewhere')} sx={choiceSx(where === 'elsewhere')}>Jinde</Button>
              </Box>
              {where === 'elsewhere' ? (
                <TextField
                  type="date"
                  label="Kdy?"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  helperText="Pokud víte datum, připomínku vám pak pošleme až před koncem platnosti té nové prohlídky."
                  fullWidth
                  slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: yearBackIso(), max: yearAheadIso(), style: { minHeight: 28 } } }}
                />
              ) : null}
              {complaint !== null ? <Alert severity="warning" sx={{ borderRadius: 2 }}>{complaint}</Alert> : null}
              <Button variant="contained" disabled={where === null || busy !== null || (where === 'elsewhere' && date !== '' && (date < yearBackIso() || date > yearAheadIso()))} onClick={() => void confirmBooked()} startIcon={busy === 'booked' ? <CircularProgress size={18} color="inherit" /> : null} sx={ctaSx(52)}>Potvrdit</Button>
              <Button variant="text" disabled={busy !== null} onClick={goBack} sx={{ minHeight: 44, color: LABEL_COLOR }}>Zpět</Button>
            </Box>
          ) : null}

          {outcome === null && step === 'examined' ? (
            <Box component="section" aria-labelledby="when-title" data-testid="step-examined" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Typography id="when-title" component="h2" tabIndex={-1} ref={(el: HTMLHeadingElement | null) => { focusRef.current = el; }} sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 800, fontSize: 20, textAlign: 'center', '&:focus, &:focus-visible': { outline: 'none', boxShadow: 'none' } }}>Kdy prohlídka byla?</Typography>
              <TextField
                type="date"
                label="Kdy?"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                fullWidth
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: yearBackIso(), max: todayIso(), style: { minHeight: 28 } } }}
              />
              {complaint !== null ? <Alert severity="warning" sx={{ borderRadius: 2 }}>{complaint}</Alert> : null}
              <Button variant="contained" disabled={date === '' || date > todayIso() || date < yearBackIso() || busy !== null} onClick={() => void give('examined', { date })} startIcon={busy === 'examined' ? <CircularProgress size={18} color="inherit" /> : null} sx={ctaSx(52)}>Potvrdit</Button>
              <Button variant="text" disabled={busy !== null} onClick={goBack} sx={{ minHeight: 44, color: LABEL_COLOR }}>Zpět</Button>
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
