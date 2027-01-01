/* ══════════════════════════════════════════════════════════════
   SPRÁVA REZERVACE  (route: /rezervace/:token)

   What the patient gets after booking: the appointment they made, a calendar
   file for whatever they use, and a button to cancel it.

   ── Why this file exists ──

   The confirmation screen has offered a "Správa rezervace" button since
   18. 9. 2026 pointing at /book/manage/{token}. No such route existed, so the
   button fell through to the catch-all, hit the AuthGuard, and put a patient on
   the STAFF LOGIN SCREEN — a login they can never pass, on their way to their
   own appointment. Measured on 19. 9. 2026 by clicking it.

   The server side was already finished and waiting: GET manage/{token},
   GET manage/{token}/calendar.ics and POST manage/{token}/cancel. This is the
   page they were built for.

   ── The token IS the identity ──

   The patient has no account, so holding this link is what proves the booking
   is theirs. That means the page shows only what somebody holding it is
   entitled to see — their činnost, their služba, their time — and nothing about
   the clinic's day, the worker, or anybody else.
   ══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Typography,
} from '@mui/material';
import {
  EventAvailableOutlined,
  EventBusyOutlined,
} from '@mui/icons-material';
import {
  ManageError,
  calendarFileUrl,
  cancelBooking,
  readBooking,
  readPlaces,
  rescheduleBooking,
} from '../../api/publicManage';
import type { ManagedBooking, ManagedPlace } from '../../api/publicManage';
import { isOwed, readVisitPaperwork } from '../../api/visitPaperwork';
import { bookableOffer, freeDays, freeSlots } from '../../api/publicBooking';
import type { BookableSlot } from '../../api/publicBooking';
import { shownPrice } from '../../components/booking/grid/appointmentPrice';
import { AddToCalendar } from '../../components/calendar/AddToCalendar';
import { readPublicClinic } from '../../api/clinicSettings';
import type { PublicClinic } from '../../api/clinicSettings';
import PublicLayout from './PublicLayout';
import { BRAND } from '../../components/public/brand';
import { NoticePane, PageTitle, Pane, Panel, PublicMain } from '../../components/public/kit';
import type { ReactNode } from 'react';
import type { SxProps, Theme } from '@mui/material/styles';
import { usePageTitle } from '../../hooks/usePageTitle';

/* The artboards' white panel; the content keeps its own spacing. */
function Card({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return <Panel component="div" sx={{ display: 'block', ...sx }}>{children}</Panel>;
}

/* Brand: the website identity every public page wears — components/public/brand.ts. */

/**
 * The appointment as the clinic reads it.
 *
 * The server answers in UTC and the browser may be anywhere. Somebody opening
 * this on a phone that thinks it is in London must still be told the Prague
 * time they are expected at, so the zone is named rather than left to the
 * device.
 */
const clinicMoment = (utc: string): string =>
  new Date(utc).toLocaleString('cs-CZ', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Prague',
  });

/** A local calendar date (YYYY-MM-DD) for the availability query, no UTC shift. */
const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The clinic's calendar day (YYYY-MM-DD) of a UTC instant. */
const pragueDay = (utc: string): string => new Date(utc).toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });

/** How far ahead a club's days are looked for: two requests of the longest stretch the server reads. */
const CLUB_STRETCH_DAYS = 90;

/** A short day label for a YYYY-MM-DD, read at noon so DST can't nudge the date. */
const dayLabel = (iso: string): string =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('cs-CZ', {
    weekday: 'short', day: 'numeric', month: 'numeric',
  });

/** The Prague clock time of a UTC instant, for a slot button. */
const slotTime = (utc: string): string =>
  new Date(utc).toLocaleTimeString('cs-CZ', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Prague',
  });

/**
 * "Cena: 1 600 Kč" - what the patient pays (Etapa 12, "ceny všude"): the price
 * the booking carries, else the public offer's price for its činnost. The
 * agreed amount is shown plain, never the list it was adjusted from. Without
 * a figure the public site's own words.
 */
export function bookingPriceLine(booking: ManagedBooking, offerPriceCzk: number | null): string {
  const price = shownPrice(booking, offerPriceCzk);
  return price.amountCzk === null ? 'Cena na dotaz' : `Cena: ${price.text}`;
}

export default function ManageBooking() {
  usePageTitle('Správa objednávky');
  const { token = '' } = useParams();

  const [booking, setBooking] = useState<ManagedBooking | null>(null);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);

  /** The clinic's own number, from settings. Empty when nobody has set one. */
  const [clinic, setClinic] = useState<PublicClinic | null>(null);
  /** The offer's price for this booking's činnost; null until read, or when the offer has none. */
  const [offerPrice, setOfferPrice] = useState<number | null>(null);

  /* Reschedule: a dialog that fetches free days, then times, then moves. */
  const [moving, setMoving] = useState(false);
  const [days, setDays] = useState<string[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slots, setSlots] = useState<Pick<BookableSlot, 'startUtc'>[] | null>(null);
  /** For a club's athlete: every free time of the club's days, read at once. */
  const [clubPlaces, setClubPlaces] = useState<ManagedPlace[]>([]);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [movingNow, setMovingNow] = useState(false);

  useEffect(() => {
    let abandoned = false;

    void readPublicClinic().then((details) => { if (!abandoned) setClinic(details); });

    return () => { abandoned = true; };
  }, []);

  useEffect(() => {
    if (token === '') {
      setLoadFailed('Odkaz na rezervaci je neúplný.');
      return undefined;
    }

    let abandoned = false;

    readBooking(token)
      .then((found) => { if (!abandoned) setBooking(found); })
      .catch((error: unknown) => {
        if (abandoned) return;

        setLoadFailed(error instanceof ManageError
          ? error.message
          : 'Rezervaci se nepodařilo načíst.');
      });

    return () => { abandoned = true; };
  }, [token]);

  /* A club's athlete the clinic knows registers no more, yet a questionnaire or a výpis may be missing. */
  const [owesPapers, setOwesPapers] = useState(false);
  const ofClub = booking !== null && (booking.clubName ?? '') !== '' && !booking.isCancelled;
  useEffect(() => {
    if (!ofClub) return undefined;
    let abandoned = false;
    readVisitPaperwork(token)
      .then((papers) => { if (!abandoned) setOwesPapers([papers.registration, papers.questionnaire, papers.report].some(isOwed)); })
      .catch(() => { /* the booking itself is what the page is for */ });
    return () => { abandoned = true; };
  }, [ofClub, token]);

  /* The manage route carries no price of its own yet; the public offer names
     the činnost's price, so it is asked once the booking says which činnost. */
  const activityId = booking?.activityId ?? null;
  const inClubDays = booking?.inClubDays === true;
  const clubName = (booking?.clubName ?? '').trim();
  const bookingHasPrice = booking !== null && (booking.agreedPriceCzk != null || booking.listPriceCzk != null);
  useEffect(() => {
    if (activityId === null || bookingHasPrice || inClubDays) return undefined;
    let abandoned = false;
    bookableOffer()
      .then((services) => {
        if (abandoned) return;
        const activity = services.flatMap((s) => s.activities).find((a) => a.id === activityId);
        setOfferPrice(activity?.priceCzk ?? null);
      })
      .catch(() => { /* no price rather than no page */ });
    return () => { abandoned = true; };
  }, [activityId, bookingHasPrice, inClubDays]);

  const confirmCancel = async (): Promise<void> => {
    setCancelling(true);
    setComplaint(null);

    try {
      setBooking(await cancelBooking(token));
      setAsking(false);
    } catch (error) {
      // The server's own sentence, not one repeated here. How late is too late
      // is a per-calendar setting now, so a number written into this file would
      // be wrong for every clinic that changed it.
      setComplaint(error instanceof ManageError
        ? error.message
        : 'Termín se nepodařilo zrušit.');
      setAsking(false);
    } finally {
      setCancelling(false);
    }
  };

  const canReschedule = booking !== null && !booking.isCancelled
    && booking.calendarId !== null && booking.activityId !== null;

  const openReschedule = async (): Promise<void> => {
    if (booking?.calendarId == null || booking.activityId == null) return;
    setMoving(true);
    setMoveError(null);
    setDay(null);
    setSlots(null);
    setDays(null);
    if (inClubDays) {
      const at = (offset: number): string => {
        const date = new Date();
        date.setDate(date.getDate() + offset);
        return isoDate(date);
      };
      try {
        const places = (await Promise.all([
          readPlaces(token, at(0), at(CLUB_STRETCH_DAYS)),
          readPlaces(token, at(CLUB_STRETCH_DAYS + 1), at(2 * CLUB_STRETCH_DAYS + 1)),
        ])).flat();
        setClubPlaces(places);
        setDays([...new Set(places.map((place) => pragueDay(place.startUtc)))]);
      } catch (error) {
        setMoveError(error instanceof ManageError ? error.message : 'Volné termíny se nepodařilo načíst.');
        setDays([]);
      }
      return;
    }
    const from = new Date();
    const to = new Date();
    to.setDate(to.getDate() + 60);
    try {
      setDays(await freeDays(booking.calendarId, booking.activityId, isoDate(from), isoDate(to)));
    } catch {
      setMoveError('Volné termíny se nepodařilo načíst.');
      setDays([]);
    }
  };

  const pickDay = async (chosen: string): Promise<void> => {
    if (booking?.calendarId == null || booking.activityId == null) return;
    setDay(chosen);
    setSlots(null);
    setMoveError(null);
    if (inClubDays) {
      setSlots(clubPlaces.filter((place) => pragueDay(place.startUtc) === chosen));
      return;
    }
    try {
      setSlots(await freeSlots(booking.calendarId, booking.activityId, chosen));
    } catch {
      setMoveError('Časy se nepodařilo načíst.');
      setSlots([]);
    }
  };

  const confirmMove = async (startUtc: string): Promise<void> => {
    setMovingNow(true);
    setMoveError(null);
    try {
      setBooking(await rescheduleBooking(token, startUtc, booking?.activityId ?? null));
      setMoving(false);
    } catch (error) {
      // Re-checked server-side: a time free when shown but taken since is refused
      // here, not silently overwritten — the server's own sentence is shown.
      setMoveError(error instanceof ManageError ? error.message : 'Termín se nepodařilo přesunout.');
    } finally {
      setMovingNow(false);
    }
  };

  const head = <PageTitle>Vaše rezervace</PageTitle>;

  /* One PublicMain whatever the state, so the title (and the page) stay the same elements while the booking loads. */
  const notice = loadFailed !== null ? (
    <>
      <Typography sx={{ fontWeight: 800, fontSize: 19 }}>
        Rezervaci jsme nenašli
      </Typography>
      <Typography variant="body2" sx={{ color: BRAND.muted }}>
        {loadFailed} Odkaz mohl být neúplný, nebo už byl termín zrušen.
        {clinic?.phone.trim()
          ? ` Zavolejte nám prosím na ${clinic.phone.trim()} a rádi to s vámi projdeme.`
          : ''}
      </Typography>
    </>
  ) : booking === null ? (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
      <CircularProgress size={18} sx={{ color: BRAND.accent }} />
      <Typography variant="body2" sx={{ color: BRAND.muted }}>
        Načítáme vaši rezervaci…
      </Typography>
    </Box>
  ) : booking.isCancelled ? (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
      <EventBusyOutlined sx={{ fontSize: 44, color: BRAND.muted, mb: 1 }} />
      <Typography sx={{ fontWeight: 800, fontSize: 21, mb: 0.5 }}>
        Termín je zrušený
      </Typography>
      <Typography variant="body2" sx={{ color: BRAND.muted, mb: 2 }}>
        {booking.activityName} — {clinicMoment(booking.startUtc)}
      </Typography>
      <Typography variant="body2" sx={{ color: BRAND.muted }}>
        {inClubDays
          ? 'Čas jsme uvolnili pro ostatní hráče. Nový termín si můžete vybrat přes odkaz od vašeho klubu.'
          : 'Čas jsme uvolnili pro ostatní. Nový termín si můžete vybrat na stránce objednání.'}
      </Typography>
      {!inClubDays && (
        <Button
          fullWidth
          variant="contained"
          disableElevation
          href="/objednat"
          sx={{ mt: 2.5, borderRadius: 999, py: 1.25, color: BRAND.ink, maxWidth: 420 }}
        >
          Vybrat nový termín
        </Button>
      )}
    </Box>
  ) : null;

  const mainView = (
    <PublicMain maxWidth="none" workspace columns={notice !== null ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)'} head={<PageTitle>Vaše rezervace</PageTitle>} gap={2.5}>
      {notice !== null ? <NoticePane>{notice}</NoticePane> : booking !== null && (
        <>
          <Pane>
            <Box sx={{ width: '100%', maxWidth: 560, mx: 'auto', my: { md: 'auto' }, py: { md: 2 } }}>
              <EventAvailableOutlined sx={{ fontSize: 44, color: BRAND.accent, mb: 1 }} />
              <Typography sx={{ fontWeight: 800, fontSize: 21, mb: 0.25 }}>
                {clinicMoment(booking.startUtc)}
              </Typography>
              <Typography variant="body2" sx={{ color: BRAND.muted, mb: 0.5 }}>
                {booking.activityName}
                {booking.serviceName !== '' && ` — ${booking.serviceName}`}
              </Typography>
              {clubName !== '' && (
                <Typography data-testid="club-line" sx={{ fontWeight: 700 }}>Klub: {clubName}</Typography>
              )}
              {/* A club agrees its own prices with the clinic, so an athlete is quoted none. */}
              {!inClubDays && (
                <Typography data-testid="price-line" sx={{ fontWeight: 700 }}>
                  {bookingPriceLine(booking, offerPrice)}
                </Typography>
              )}
            </Box>
          </Pane>

          <Pane>
            <Box sx={{ width: '100%', maxWidth: 560, mx: 'auto', my: { md: 'auto' }, py: { md: 2 } }}>
              {complaint !== null && (
                <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                  {complaint}
                </Alert>
              )}

              {(booking.needsRegistration === true || owesPapers) && (
                <Box sx={{ mb: 2.5, p: 2.25, borderRadius: 3, bgcolor: BRAND.accentWash, border: `1px solid ${BRAND.accentEdge}` }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 17, mb: 0.5 }}>Doplňte podklady k prohlídce</Typography>
                  <Typography variant="body2" sx={{ color: BRAND.muted, mb: 1.5 }}>
                    Před návštěvou prosím vyplňte údaje a pošlete podklady, které k prohlídce potřebujeme.
                  </Typography>
                  <Button
                    fullWidth
                    variant="contained"
                    disableElevation
                    href={`/rezervace/${encodeURIComponent(token)}/podklady`}
                    sx={{ borderRadius: 999, py: 1.25, minHeight: 48, color: BRAND.ink }}
                  >
                    Zobrazit, co chybí
                  </Button>
                </Box>
              )}

              {/*
                A real https link to the server's .ics (inline, text/calendar): Safari on iPhone
                and Mac offers "Add to calendar" for it, Android and desktop hand it to the
                calendar app. Google gets its own link.
              */}
              <Box sx={{ mb: 2.5 }}>
                <AddToCalendar
                  fullWidth
                  icsContained={booking.needsRegistration !== true}
                  heading="Přidat do kalendáře"
                  variant="outlined"
                  icsUrl={calendarFileUrl(token)}
                  event={{
                    startUtc: booking.startUtc,
                    endUtc: booking.endUtc,
                    title: [booking.activityName, clinic?.name].map((x) => (x ?? '').trim()).filter((x) => x !== '').join(' — '),
                    location: clinic?.address?.trim() || null,
                    uid: `${booking.appointmentId}@sportmedical`,
                  }}
                  buttonSx={{ borderRadius: 999, py: 1.25, minHeight: 48, color: BRAND.ink, borderColor: BRAND.line, boxShadow: 'none' }}
                />
              </Box>

              {canReschedule && (
                <Button
                  fullWidth
                  variant="outlined"
                  color="inherit"
                  onClick={() => { void openReschedule(); }}
                  sx={{ borderRadius: 999, py: 1.1, borderColor: BRAND.line, mb: 2.5 }}
                >
                  Přesunout na jiný čas
                </Button>
              )}

              <Box sx={{ borderTop: `1px solid ${BRAND.line}`, pt: 2.5 }}>
                <Typography variant="body2" sx={{ color: BRAND.muted, mb: 1.5 }}>
                  Nemůžete přijít? Zrušte termín prosím co nejdřív, ať ho
                  můžeme nabídnout někomu jinému.
                </Typography>
                <Button
                  fullWidth
                  variant="outlined"
                  color="inherit"
                  onClick={() => setAsking(true)}
                  sx={{ borderRadius: 999, py: 1.1, borderColor: BRAND.line }}
                >
                  Zrušit termín
                </Button>
              </Box>
            </Box>
          </Pane>
        </>
      )}
    </PublicMain>
  );

  return (
    <PublicLayout clinic={clinic}>
      {mainView}

      <Box sx={{ display: 'contents' }}>
        {/*
          Cancelling gives the time away to whoever books it next, and there is
          no undo. A confirm step for a one-click irreversible action is the
          least this owes somebody who meant to press the other button.
        */}
        <Dialog open={asking} onClose={() => setAsking(false)}>
          <DialogTitle sx={{ fontWeight: 800 }}>Opravdu zrušit termín?</DialogTitle>
          <DialogContent>
            <DialogContentText>
              {booking !== null && clinicMoment(booking.startUtc)} — tento čas
              hned nabídneme dalším zájemcům a vrátit ho zpět už nepůjde.
            </DialogContentText>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
            <Button onClick={() => setAsking(false)} color="inherit" sx={{ borderRadius: 999, minHeight: 44 }}>
              Nechat termín
            </Button>
            <Button
              onClick={() => { void confirmCancel(); }}
              disabled={cancelling}
              variant="contained"
              disableElevation
              sx={{ borderRadius: 999, color: BRAND.ink, minHeight: 44 }}
            >
              {cancelling ? 'Rušíme…' : 'Ano, zrušit'}
            </Button>
          </DialogActions>
        </Dialog>

        {/* Move the booking: pick a free day, then a free time; the server
            re-checks and refuses a time taken since it was shown. */}
        <Dialog open={moving} onClose={() => setMoving(false)} fullWidth maxWidth="xs">
          <DialogTitle sx={{ fontWeight: 800 }}>Přesunout termín</DialogTitle>
          <DialogContent>
            {moveError !== null && (
              <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>{moveError}</Alert>
            )}

            {days === null ? (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1 }}>
                <CircularProgress size={18} sx={{ color: BRAND.accent }} />
                <Typography variant="body2" sx={{ color: BRAND.muted }}>Hledáme volné dny…</Typography>
              </Box>
            ) : days.length === 0 ? (
              <Typography variant="body2" sx={{ color: BRAND.muted }}>
                {inClubDays ? 'Ve dnech vašeho klubu už není jiný volný termín.' : 'V nejbližších týdnech není volný termín.'}
                {clinic?.phone.trim() ? ` Zavolejte nám prosím na ${clinic.phone.trim()}.` : ''}
              </Typography>
            ) : day === null ? (
              <>
                <Typography variant="body2" sx={{ color: BRAND.muted, mb: 1 }}>
                  {inClubDays ? 'Vyberte jeden ze dnů vašeho klubu:' : 'Vyberte den:'}
                </Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  {days.map((d) => (
                    <Button
                      key={d}
                      size="small"
                      variant="outlined"
                      color="inherit"
                      onClick={() => { void pickDay(d); }}
                      sx={{ borderRadius: 2, borderColor: BRAND.line, minHeight: 44 }}
                    >
                      {dayLabel(d)}
                    </Button>
                  ))}
                </Box>
              </>
            ) : (
              <>
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => { setDay(null); setSlots(null); }}
                  sx={{ mb: 1, minHeight: 44 }}
                >
                  ← jiný den
                </Button>
                <Typography variant="body2" sx={{ color: BRAND.muted, mb: 1 }}>
                  {dayLabel(day)} — vyberte čas:
                </Typography>
                {slots === null ? (
                  <CircularProgress size={18} sx={{ color: BRAND.accent }} />
                ) : slots.length === 0 ? (
                  <Typography variant="body2" sx={{ color: BRAND.muted }}>
                    Na tento den už není volno. Zkuste jiný.
                  </Typography>
                ) : (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {slots.map((s) => (
                      <Button
                        key={s.startUtc}
                        size="small"
                        variant="contained"
                        disableElevation
                        disabled={movingNow}
                        onClick={() => { void confirmMove(s.startUtc); }}
                        sx={{ borderRadius: 2, color: BRAND.ink, minHeight: 44, minWidth: 44 }}
                      >
                        {slotTime(s.startUtc)}
                      </Button>
                    ))}
                  </Box>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setMoving(false)} color="inherit" sx={{ borderRadius: 999, minHeight: 44 }}>
              Zavřít
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    </PublicLayout>
  );
}
