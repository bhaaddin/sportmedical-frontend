/*
 * The page behind the link in the e-mails "Přístup do portálu" and "Nové heslo"
 * (route: /portal/heslo#<token>). The token stands after the '#', so it reaches
 * no server log and no referrer; the page sends it in the body of its calls.
 * The link works once: with the password set, the patient is signed in.
 */

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import {
  PortalRequestError, forgetPortalToken, readPasswordLink, rememberPortalToken, setPasswordByLink,
} from '../../api/patientPortal';
import type { PasswordLink } from '../../api/patientPortal';
import { BRAND } from '../../components/public/brand';
import { PORTAL_SIGN_IN_PATH } from '../../components/public/PublicHeader';
import { LABEL_COLOR, LoadError, ctaSx } from '../../components/public/kit';
import { usePageTitle } from '../../hooks/usePageTitle';
import AuthFrame from './portal/AuthFrame';
import NewPasswordFields, { passwordComplaint } from './portal/NewPasswordFields';
import { portalPath } from './PatientSignIn';

type Standing = { kind: 'reading' } | { kind: 'dead' } | { kind: 'failed'; message: string } | { kind: 'ready'; link: PasswordLink };

export default function PortalNewPassword() {
  usePageTitle('Nové heslo do portálu');
  const navigate = useNavigate();
  const { hash } = useLocation();
  const token = hash.replace(/^#/, '');
  const [standing, setStanding] = useState<Standing>({ kind: 'reading' });
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [complaint, setComplaint] = useState<string | null>(null);

  useEffect(() => {
    if (token === '') {
      setStanding({ kind: 'dead' });
      return undefined;
    }
    let alive = true;
    setStanding({ kind: 'reading' });
    readPasswordLink(token)
      .then((link) => { if (alive) setStanding(link === null ? { kind: 'dead' } : { kind: 'ready', link }); })
      .catch((error: unknown) => {
        if (alive) setStanding({ kind: 'failed', message: error instanceof PortalRequestError ? error.message : 'Odkaz se nepodařilo ověřit.' });
      });
    return () => { alive = false; };
  }, [token, attempt]);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const wrong = passwordComplaint(password, again);
    setComplaint(wrong);
    if (wrong !== null) return;
    setBusy(true);
    try {
      const signedIn = await setPasswordByLink(token, password);
      // Whoever was signed in on this tab before, it is this patient's now.
      forgetPortalToken();
      rememberPortalToken(signedIn);
      navigate(portalPath(signedIn), { replace: true });
    } catch (error) {
      if (error instanceof PortalRequestError && error.status === 404) setStanding({ kind: 'dead' });
      else setComplaint(error instanceof PortalRequestError ? error.message : 'Heslo se nepodařilo uložit.');
      setBusy(false);
    }
  };

  if (standing.kind === 'reading') {
    return (
      <AuthFrame title="Nové heslo">
        <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, color: LABEL_COLOR }}>
          <CircularProgress size={22} sx={{ color: BRAND.accent }} /><Typography>Ověřujeme odkaz…</Typography>
        </Box>
      </AuthFrame>
    );
  }
  if (standing.kind === 'failed') {
    return <AuthFrame title="Nové heslo"><LoadError what={standing.message} onRetry={() => setAttempt((n) => n + 1)} /></AuthFrame>;
  }
  if (standing.kind === 'dead') {
    return (
      <AuthFrame title="Odkaz už neplatí" sub="Vypršel, nebo už byl použitý. Na přihlašovací stránce si klepnutím na „Zapomenuté heslo?“ vyžádáte nový.">
        <Button variant="contained" component={RouterLink} to={PORTAL_SIGN_IN_PATH} sx={ctaSx(50)}>Přejít na přihlášení</Button>
      </AuthFrame>
    );
  }

  const { link } = standing;
  return (
    <AuthFrame
      title={link.hasPassword ? 'Nové heslo' : `Vítejte, ${link.givenName}`}
      sub={link.hasPassword ? 'Zvolte si nové heslo do portálu. To staré přestane platit.' : 'Nastavte si heslo a portál je váš.'}
    >
      <Box component="form" onSubmit={(event) => { void submit(event); }} noValidate sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <TextField label="Přihlašovací e-mail" type="email" autoComplete="username" value={link.email} fullWidth slotProps={{ input: { readOnly: true } }} />
        <NewPasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} autoFocus />
        {complaint !== null && <Alert severity="warning" role="alert">{complaint}</Alert>}
        <Button type="submit" variant="contained" disabled={busy} sx={ctaSx(50)}>{busy ? 'Ukládám…' : 'Uložit heslo a otevřít portál'}</Button>
      </Box>
    </AuthFrame>
  );
}
