/* ══════════════════════════════════════════════════════════════
   PATIENT PORTAL  (route: /portal/:token; /portal shows the sign-in)

   The patient's own home. Přehled answers the three questions people open it
   with: when am I going, what is still missing, until when is my examination
   valid. The rest has a tab of its own: Termíny, Výsledky, Dokumenty, Můj účet.
   The token in the URL is the identity (the same model as the manage and
   completion links). A parent also opens the children the clinic confirmed.

   Wears the V-Web2 frame (PublicLayout). Phone: one column, the booking action
   pinned at the bottom. iPad and desktop: two columns.
   ══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import { LogoutOutlined } from '@mui/icons-material';
import {
  PortalAuthError, PortalCancelError, cancelPortalAppointment, forgetPortalToken, openPortal, rememberPortalToken, signOutEverywhere, signOutHere,
} from '../../api/patientPortal';
import type { PortalAppointment, PortalDashboard } from '../../api/patientPortal';
import { readPublicClinic } from '../../api/clinicSettings';
import type { PublicClinic } from '../../api/clinicSettings';
import { useDevice } from '../../layout/useDevice';
import PublicLayout from './PublicLayout';
import PatientSignIn from './PatientSignIn';
import PortalNav, { portalViewOf } from './portal/PortalNav';
import type { PortalPerson, PortalView } from './portal/PortalNav';
import { AppointmentRow, NextAppointmentCard } from './portal/AppointmentCards';
import MoveAppointment from './portal/MoveAppointment';
import { PaperworkCard, ToPayCard, ValidityCard } from './portal/OverviewCards';
import { ChildrenCard, ClinicContactCard, ContactsCard, PasswordCard, SignOutCard } from './portal/AccountView';
import { DocumentsCard, InvoicesCard } from './portal/DocumentsView';
import { Quiet, Section, linkSx, plainList } from './portal/parts';
import { dateAndTime } from './portal/portalText';
import ResultsView, { MeasurementTiles } from './portal/ResultsView';
import { toMeasurements } from './portal/resultsModel';
import { BRAND } from '../../components/public/brand';
import {
  LABEL_COLOR, LoadError, NoticeScreen, PageTitle, PaneColumn, PinnedBar, PublicMain, ctaSx, ghostSx, longWhen, scrollPublicTop,
} from '../../components/public/kit';
import { LANDING_PATH, PORTAL_SIGN_IN_PATH } from '../../components/public/PublicHeader';
import { usePageTitle } from '../../hooks/usePageTitle';

const TWO_COLUMNS = 'minmax(0, 1.5fr) minmax(0, 1fr)';

function Waiting({ text }: { text: string }) {
  return (
    <Box role="status" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5, color: LABEL_COLOR }}>
      <CircularProgress size={22} sx={{ color: BRAND.accent }} />
      <Typography>{text}</Typography>
    </Box>
  );
}

const BookButton = ({ label = 'Objednat termín', height = 46, quiet = false }: { label?: string; height?: number; quiet?: boolean }) => (
  <Button variant={quiet ? 'outlined' : 'contained'} component={RouterLink} to={LANDING_PATH} sx={quiet ? ghostSx(height) : ctaSx(height)}>{label}</Button>
);

export default function PatientPortal() {
  usePageTitle('Můj portál');
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const device = useDevice();
  const [params, setParams] = useSearchParams();
  const view = portalViewOf(params.get('zalozka'));

  const [dashboard, setDashboard] = useState<PortalDashboard | null>(null);
  /** The child whose record is open; null for the person who signed in. Never in the address. */
  const [person, setPerson] = useState<string | null>(null);
  const [moving, setMoving] = useState<PortalAppointment | null>(null);
  const [notice, setNotice] = useState<{ severity: 'success' | 'warning'; text: string } | null>(null);
  const [clinic, setClinic] = useState<PublicClinic | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ok' | 'error' | 'no-token'>(token ? 'loading' : 'no-token');
  /** Only the newest question may answer: a slow record must not replace the one opened after it. */
  const ticket = useRef(0);

  const show = useCallback(async (whose: string | null): Promise<boolean> => {
    if (!token) return false;
    const mine = ++ticket.current;
    const data = await openPortal(token, whose);
    if (mine !== ticket.current) return true;
    if (data === null) return false;
    setDashboard(data);
    setPerson(whose);
    return true;
  }, [token]);

  useEffect(() => {
    if (!token) {
      setState('no-token');
      return undefined;
    }
    let alive = true;
    setState('loading');
    void show(null).then((opened) => {
      if (!alive) return;
      setState(opened ? 'ok' : 'error');
      // The link that worked becomes this tab's sign-in, so "Můj portál" in
      // the header and /portal lead back here until the tab closes.
      if (opened) rememberPortalToken(token);
    });
    readPublicClinic()
      .then((details) => { if (alive) setClinic(details); })
      .catch(() => { /* no contact card rather than a broken one */ });
    return () => {
      alive = false;
      ticket.current += 1;
    };
  }, [token, attempt, show]);

  const go = (next: PortalView): void => {
    const nextParams = new URLSearchParams(params);
    if (next === 'prehled') nextParams.delete('zalozka');
    else nextParams.set('zalozka', next);
    setParams(nextParams, { replace: true });
    scrollPublicTop();
  };

  const openPerson = async (id: string | null): Promise<void> => {
    if (id === person) return;
    setNotice(null);
    if (await show(id)) go(view === 'ucet' ? 'prehled' : view);
    else setNotice({ severity: 'warning', text: 'Tyto údaje se nepodařilo otevřít. Zkuste to prosím znovu.' });
  };

  /* After a change the dashboard is re-read, so what is shown is what the
     server now holds, never a guess. */
  const done = async (text: string): Promise<void> => {
    await show(person);
    setNotice({ severity: 'success', text });
    scrollPublicTop();
  };

  const cancel = async (appointment: PortalAppointment): Promise<void> => {
    if (!token || !window.confirm(`Opravdu zrušit termín ${longWhen(appointment.startUtc)}?`)) return;
    try {
      await cancelPortalAppointment(token, appointment.id, person);
      await done('Termín byl zrušen.');
    } catch (error) {
      setNotice({ severity: 'warning', text: error instanceof PortalCancelError ? error.message : 'Termín se nepodařilo zrušit.' });
      scrollPublicTop();
    }
  };

  const leave = (): void => {
    forgetPortalToken();
    navigate(PORTAL_SIGN_IN_PATH, { replace: true });
  };

  const signOut = (): void => {
    if (token) void signOutHere(token);
    leave();
  };

  const signOutEverywhereNow = async (): Promise<void> => {
    if (!token || !window.confirm('Odhlásit se ze všech zařízení? Odkazy a přihlášení, které teď používáte, přestanou platit.')) return;
    try {
      await signOutEverywhere(token);
      leave();
    } catch (error) {
      setNotice({ severity: 'warning', text: error instanceof PortalAuthError ? error.message : 'Odhlášení se nepodařilo.' });
    }
  };

  /* /portal without a token is the sign-in page. */
  if (state === 'no-token') return <PatientSignIn />;

  const headerActions = state === 'ok' ? (
    <Button
      onClick={signOut}
      startIcon={<LogoutOutlined sx={{ fontSize: 18 }} />}
      sx={{ color: BRAND.onInk, fontWeight: 600, fontSize: 14, minHeight: 44, px: 1.5, '&:hover': { color: '#FFFFFF', bgcolor: BRAND.onInkWash } }}
    >
      Odhlásit
    </Button>
  ) : undefined;

  if (state !== 'ok' || dashboard === null || !token) {
    return (
      <PublicLayout clinic={clinic} hidePortalLink>
        {state === 'error' ? (
          <NoticeScreen head={<PageTitle>Váš portál</PageTitle>} maxWidth={760}>
            <LoadError what="Tento odkaz už neplatí, je neúplný, nebo se portál nepodařilo načíst. Přihlaste se prosím heslem, nebo to zkuste znovu." onRetry={() => setAttempt((n) => n + 1)} />
            <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
              <Button variant="contained" component={RouterLink} to={PORTAL_SIGN_IN_PATH} onClick={forgetPortalToken} sx={ctaSx(50)}>Přihlásit se heslem</Button>
              <BookButton label="Objednat se" height={50} quiet />
            </Box>
          </NoticeScreen>
        ) : <NoticeScreen><Waiting text="Načítáme váš portál…" /></NoticeScreen>}
      </PublicLayout>
    );
  }

  const me = dashboard.me ?? null;
  const isSelf = person === null;
  const [next, ...otherUpcoming] = dashboard.appointments;
  const invoices = dashboard.invoices ?? [];
  const measurements = toMeasurements(dashboard.results);
  const address = clinic?.address.trim() ?? '';
  const fullName = `${dashboard.givenName} ${dashboard.familyName}`.trim();
  const children = me?.children ?? [];
  const people: PortalPerson[] = [
    { id: null, name: me?.signedInName || fullName },
    ...children.map((child) => ({ id: child.id, name: `${child.givenName} ${child.familyName}`.trim() })),
  ];
  const actions = { onMove: setMoving, onCancel: (appointment: PortalAppointment) => { void cancel(appointment); } };

  const head = (title: string, sub?: string): ReactNode => (
    <>
      <PageTitle sub={isSelf ? sub : fullName}>{title}</PageTitle>
      {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
    </>
  );
  /* The phone's main action, pinned at the bottom of the screen. */
  const pinned = device === 'phone' ? <PinnedBar label="Objednat termín"><BookButton height={50} /></PinnedBar> : undefined;
  const page = (title: string, left: ReactNode, right?: ReactNode, foot?: ReactNode, sub?: string) => (
    <PublicMain key={view} maxWidth={1240} workspace columns={right === undefined ? undefined : TWO_COLUMNS} head={head(title, sub)} foot={foot} gap={2.5}>
      <PaneColumn>{left}</PaneColumn>
      {right !== undefined && <PaneColumn>{right}</PaneColumn>}
    </PublicMain>
  );

  const nothingAhead = (
    <Section id="portal-no-appointment" title="Nemáte žádný nadcházející termín">
      <Quiet>Vyberte si volný čas online, zabere to pár minut.</Quiet>
      {device !== 'phone' && <Box><BookButton /></Box>}
    </Section>
  );

  const views: Record<PortalView, () => ReactNode> = {
    prehled: () => page(
      isSelf ? `Dobrý den, ${dashboard.givenName}` : 'Přehled',
      <>
        {next !== undefined ? <NextAppointmentCard appointment={next} address={address} own={dashboard.me?.isSelf !== false} {...actions} /> : nothingAhead}
        {me?.paperwork && (
          <PaperworkCard key={person ?? 'self'} token={token} person={person} paperwork={me.paperwork} onDone={() => { void done('Děkujeme, dotazník máme.'); }} />
        )}
        {otherUpcoming.length > 0 && (
          <Section id="portal-more" title={`Další termíny: ${otherUpcoming.length}`} action={<Button onClick={() => go('terminy')} sx={linkSx}>Zobrazit</Button>}>
            <Quiet>Nejbližší z nich: {longWhen(otherUpcoming[0].startUtc)}</Quiet>
          </Section>
        )}
      </>,
      <>
        {me?.validity && <ValidityCard validity={me.validity} />}
        {measurements.length > 0 && (
          <Section id="portal-last-result" title="Jak se vyvíjíte" action={<Button onClick={() => go('vysledky')} sx={linkSx}>Všechna měření</Button>}>
            <Quiet>Poslední měření · {measurements[0].date}</Quiet>
            <MeasurementTiles m={measurements[0]} compact />
          </Section>
        )}
        <ToPayCard invoices={invoices} onOpen={() => go('dokumenty')} />
        {isSelf && dashboard.hasPassword !== true && (
          <PasswordCard token={token} hasPassword={false} onPasswordSet={() => { void show(null); }} />
        )}
        <ClinicContactCard clinic={clinic} />
      </>,
      pinned,
    ),
    terminy: () => page(
      'Termíny',
      <>
        {dashboard.appointments.length === 0 ? nothingAhead : (
          <Section id="portal-upcoming" title="Nadcházející" action={device !== 'phone' ? <BookButton label="Objednat další termín" height={44} quiet /> : undefined}>
            <Box component="ul" sx={plainList}>
              {dashboard.appointments.map((appointment) => <AppointmentRow key={appointment.id} appointment={appointment} {...actions} />)}
            </Box>
          </Section>
        )}
      </>,
      <Section id="portal-past" title="Vaše návštěvy">
        {dashboard.pastAppointments.length === 0 ? <Quiet>Zatím tu není žádná návštěva.</Quiet> : (
          <Box component="ul" sx={plainList}>
            {dashboard.pastAppointments.map((appointment) => <AppointmentRow key={appointment.id} appointment={appointment} past />)}
          </Box>
        )}
      </Section>,
      pinned,
    ),
    vysledky: () => <ResultsView results={dashboard.results} />,
    dokumenty: () => page(
      'Dokumenty',
      <DocumentsCard token={token} person={person} documents={dashboard.documents} />,
      <InvoicesCard invoices={invoices} />,
    ),
    ucet: () => page(
      isSelf ? 'Můj účet' : 'Kontakty',
      <>
        <ContactsCard
          key={person ?? 'self'}
          token={token}
          person={person}
          email={dashboard.email ?? null}
          phone={me?.phone ?? null}
          needsPassword={dashboard.hasPassword === true}
          onSaved={(said) => { void done(said); }}
        />
        {isSelf && <ChildrenCard items={children} onOpen={(id) => { void openPerson(id); }} />}
      </>,
      <>
        {isSelf && (
          <PasswordCard token={token} hasPassword={dashboard.hasPassword === true} onPasswordSet={() => setDashboard((d) => (d ? { ...d, hasPassword: true } : d))} />
        )}
        <ClinicContactCard clinic={clinic} />
        <SignOutCard onSignOut={signOut} onSignOutEverywhere={() => { void signOutEverywhereNow(); }} />
      </>,
    ),
  };

  return (
    <PublicLayout clinic={clinic} hidePortalLink extra={headerActions}>
      <PortalNav view={view} go={go} people={people} person={person} onPerson={(id) => { void openPerson(id); }} />
      {views[view]()}
      {moving !== null && (
        <MoveAppointment
          token={token}
          person={person}
          appointment={moving}
          phone={clinic?.phone.trim() ?? ''}
          onClose={() => setMoving(null)}
          onMoved={(startUtc) => {
            setMoving(null);
            void done(`Termín je přesunutý na ${dateAndTime(startUtc)}. Potvrzení vám pošleme e-mailem.`);
          }}
        />
      )}
    </PublicLayout>
  );
}
