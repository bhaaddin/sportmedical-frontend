/* ══════════════════════════════════════════════════════════════
   PŘIHLÁŠENÍ DO PORTÁLU  (route: /portal/prihlaseni, and /portal without a token)

   E-mail and password → POST /api/patient-portal/login → { token } → the
   token is kept in sessionStorage for this tab and the patient lands on
   /portal/{token}, the same page their personal link opens.

   "Zapomenuté heslo?" asks for a one-time link by e-mail. What the page says
   afterwards is the same for every address: whether somebody is a patient here
   is nobody else's business.

   Phone: one field per row, "Přihlásit se" pinned at the bottom of the screen.
   ══════════════════════════════════════════════════════════════ */

import { usePageTitle } from '../../hooks/usePageTitle';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import {
  PortalAuthError, PortalRequestError, askForNewPassword, portalLogin, portalSignInMessage, readPortalToken, rememberPortalToken,
} from '../../api/patientPortal';
import { useIsPhone } from '../../layout/useDevice';
import { useSlotTexts } from '../../site/useSlotTexts';
import { BRAND } from '../../components/public/brand';
import { LABEL_COLOR, NoticeBox, PinnedBar, ctaSx, ghostSx } from '../../components/public/kit';
import AuthFrame from './portal/AuthFrame';

export const portalPath = (token: string): string => `/portal/${encodeURIComponent(token)}`;

const formSx = { display: 'flex', flexDirection: 'column', gap: 2, flex: '1 0 auto', width: '100%' } as const;
const looksLikeEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

function SubmitBar({ label, busyLabel, busy }: { label: string; busyLabel: string; busy: boolean }) {
  const phone = useIsPhone();
  return (
    <PinnedBar label={label}>
      <Button
        type="submit"
        variant="contained"
        disabled={busy}
        startIcon={busy ? <CircularProgress size={18} sx={{ color: BRAND.ink }} /> : undefined}
        sx={{ ...ctaSx(50), ...(phone ? {} : { width: '100%' }) }}
      >
        {busy ? busyLabel : label}
      </Button>
    </PinnedBar>
  );
}

/** Asks for the e-mail and says the same sentence whatever it was. */
function ForgottenPassword({ email: known, onBack }: { email: string; onBack: () => void }) {
  const txt = useSlotTexts(['formulare.portal.forgot.sent'] as const);
  const [email, setEmail] = useState(known);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    if (!looksLikeEmail(email)) {
      setComplaint(email.trim() === '' ? 'Vyplňte prosím e-mail.' : 'Zadaný e-mail není ve správném formátu.');
      return;
    }
    setBusy(true);
    setComplaint(null);
    try {
      await askForNewPassword(email);
      setSent(true);
    } catch (error) {
      setComplaint(error instanceof PortalRequestError ? error.message : 'Žádost se nepodařilo odeslat. Zkuste to prosím znovu.');
    }
    setBusy(false);
  };

  if (sent) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Alert severity="success" role="status">{txt['formulare.portal.forgot.sent']}</Alert>
        <Button variant="outlined" onClick={onBack} sx={ghostSx(48)}>Zpět na přihlášení</Button>
      </Box>
    );
  }
  return (
    <Box component="form" onSubmit={(event) => { void submit(event); }} noValidate sx={{ ...formSx, flexGrow: 0 }}>
      <TextField label="E-mail" type="email" autoComplete="username" value={email} onChange={(event) => { setEmail(event.target.value); setComplaint(null); }} error={complaint !== null} fullWidth autoFocus />
      {complaint !== null && <Alert severity="warning" role="alert">{complaint}</Alert>}
      <Button type="submit" variant="contained" disabled={busy} sx={ctaSx(50)}>{busy ? 'Odesílám…' : 'Poslat odkaz'}</Button>
      <Button onClick={onBack} sx={{ minHeight: 44, color: LABEL_COLOR }}>Zpět na přihlášení</Button>
    </Box>
  );
}

export default function PatientSignIn() {
  usePageTitle('Přihlášení do portálu');
  const txt = useSlotTexts(['formulare.portal.signin.sub', 'formulare.portal.signin.no-password', 'formulare.portal.forgot.sub'] as const);
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [forgotten, setForgotten] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);

  /* A tab that already signed in goes straight to its portal. */
  useEffect(() => {
    const token = readPortalToken();
    if (token !== null) navigate(portalPath(token), { replace: true });
  }, [navigate]);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const trimmed = email.trim();
    if (trimmed === '' || password === '') {
      setComplaint('Vyplňte prosím e-mail i heslo.');
      return;
    }

    setBusy(true);
    setComplaint(null);
    try {
      const token = await portalLogin(trimmed, password);
      rememberPortalToken(token);
      navigate(portalPath(token));
    } catch (error) {
      setComplaint(error instanceof PortalAuthError ? portalSignInMessage(error.status, error.message) : portalSignInMessage(0, undefined));
      setBusy(false);
    }
  };

  if (forgotten) {
    return (
      <AuthFrame title="Zapomenuté heslo" sub={txt['formulare.portal.forgot.sub']}>
        <ForgottenPassword email={email} onBack={() => setForgotten(false)} />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Přihlášení do portálu" sub={phone ? txt['formulare.portal.signin.sub'] : undefined}>
      <Box component="form" onSubmit={(event) => { void submit(event); }} noValidate sx={{ ...formSx, flexGrow: phone ? 1 : 0 }}>
        <TextField label="E-mail" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} fullWidth autoFocus />
        <TextField label="Heslo" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} fullWidth />
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: -1 }}>
          <Button onClick={() => setForgotten(true)} sx={{ minHeight: 44, px: 1, mr: -1, color: '#A8560D', fontWeight: 700, fontSize: 15 }}>Zapomenuté heslo?</Button>
        </Box>
        {complaint !== null && <Alert severity="warning" role="alert">{complaint}</Alert>}
        {phone && <NoticeBox tone="plain">{txt['formulare.portal.signin.no-password']}</NoticeBox>}
        <SubmitBar label="Přihlásit se" busyLabel="Přihlašuji…" busy={busy} />
        {!phone && <Typography sx={{ fontSize: 14, color: LABEL_COLOR, lineHeight: 1.55 }}>{txt['formulare.portal.signin.no-password']}</Typography>}
      </Box>
    </AuthFrame>
  );
}
