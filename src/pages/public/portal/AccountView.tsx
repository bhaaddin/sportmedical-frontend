/* "Můj účet": the contacts, the children, the password, and where to turn for help. */

import { useState } from 'react';
import type { FormEvent } from 'react';
import { Alert, Box, Button, TextField, Typography } from '@mui/material';
import { DirectionsOutlined, EmailOutlined, LogoutOutlined, PhoneOutlined, PlaceOutlined } from '@mui/icons-material';
import {
  PortalAuthError, PortalRequestError, changePortalContacts, changePortalPassword, setPortalPassword,
} from '../../../api/patientPortal';
import type { PortalChild } from '../../../api/patientPortal';
import type { PublicClinic } from '../../../api/clinicSettings';
import { BRAND, mapsHref, telHref } from '../../../components/public/brand';
import { FieldLabel, LABEL_COLOR, Panel, PanelTitle, ctaSx, ghostSx } from '../../../components/public/kit';
import { EmailTextField } from '../../../components/ui/EmailTextField';
import { PhoneField } from '../../../components/ui/PhoneField';
import { useSlotText } from '../../../site/SlotText';
import NewPasswordFields, { passwordComplaint } from './NewPasswordFields';
import { Quiet, Row, Section, plainList } from './parts';
import { ageText, longDay } from './portalText';

type Contact = 'email' | 'phone';

/** One contact being corrected. An e-mail is what the patient signs in with, so it takes their password. */
function ContactForm({ token, person, contact, value, needsPassword, onSaved, onCancel }: {
  token: string; person: string | null; contact: Contact; value: string; needsPassword: boolean; onSaved: () => void; onCancel: () => void;
}) {
  const [next, setNext] = useState(value);
  const [password, setPassword] = useState('');
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [complaint, setComplaint] = useState<PortalRequestError | null>(null);
  const field = complaint?.fields[contact];
  const passwordSaid = complaint?.fields.currentPassword;

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy || refused) return;
    if (next.trim() === '') {
      setComplaint(new PortalRequestError('', 400, { [contact]: contact === 'email' ? 'Vyplňte prosím e-mail.' : 'Vyplňte prosím telefon.' }));
      return;
    }
    setBusy(true);
    setComplaint(null);
    try {
      await changePortalContacts(token, person, {
        [contact]: next.trim(),
        ...(contact === 'email' && password !== '' ? { currentPassword: password } : {}),
      });
      onSaved();
    } catch (error) {
      setComplaint(error instanceof PortalRequestError ? error : new PortalRequestError('Změnu se nepodařilo uložit.', 0));
      setBusy(false);
    }
  };

  return (
    <Box component="form" noValidate onSubmit={(event) => { void submit(event); }} sx={{ display: 'grid', gap: 1.5, py: 0.5 }}>
      {contact === 'email' ? (
        <EmailTextField label="Nový e-mail" value={next} onChange={(typed) => { setNext(typed); setComplaint(null); }} onRefusedChange={setRefused} error={field !== undefined} helperText={field} autoFocus fullWidth disabled={busy} />
      ) : (
        <Box sx={{ display: 'grid', gap: 0.75 }}>
          <FieldLabel>Nový telefon</FieldLabel>
          <PhoneField label="Nový telefon" value={next} onChange={(typed) => { setNext(typed); setComplaint(null); }} error={field !== undefined} helperText={field} autoFocus disabled={busy} showCountryNote={false} />
        </Box>
      )}
      {contact === 'email' && needsPassword && (
        <TextField
          label="Vaše heslo do portálu"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={passwordSaid !== undefined}
          helperText={passwordSaid ?? 'Kvůli bezpečnosti: e-mailem se přihlašujete.'}
          disabled={busy}
          fullWidth
        />
      )}
      {complaint !== null && complaint.message !== '' && field === undefined && passwordSaid === undefined && <Alert severity="warning">{complaint.message}</Alert>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button type="submit" variant="contained" disabled={busy || refused} sx={ctaSx(46)}>{busy ? 'Ukládám…' : 'Uložit'}</Button>
        <Button variant="outlined" onClick={onCancel} disabled={busy} sx={ghostSx(46)}>Zrušit</Button>
      </Box>
    </Box>
  );
}

export function ContactsCard({ token, person, email, phone, needsPassword, onSaved }: {
  token: string; person: string | null; email: string | null; phone: string | null; needsPassword: boolean; onSaved: (said: string) => void;
}) {
  const [editing, setEditing] = useState<Contact | null>(null);
  const rows: { contact: Contact; label: string; value: string | null }[] = [
    { contact: 'email', label: 'E-mail', value: email },
    { contact: 'phone', label: 'Telefon', value: phone },
  ];
  return (
    <Section id="portal-contacts" title="Kontaktní údaje">
      <Box component="ul" sx={plainList}>
        {rows.map(({ contact, label, value }) => (
          <Row
            key={contact}
            action={editing === contact ? undefined : (
              <Button variant="outlined" onClick={() => setEditing(contact)} aria-label={`${value ? 'Upravit' : 'Doplnit'} ${label.toLowerCase()}`} sx={ghostSx(44)}>
                {value ? 'Upravit' : 'Doplnit'}
              </Button>
            )}
          >
            {editing === contact ? (
              <ContactForm
                token={token}
                person={person}
                contact={contact}
                value={value ?? ''}
                needsPassword={needsPassword}
                onCancel={() => setEditing(null)}
                onSaved={() => {
                  setEditing(null);
                  onSaved(contact === 'phone' ? 'Telefon je změněný.' : person === null ? 'E-mail je změněný. Přihlašujete se teď novou adresou.' : 'E-mail je změněný.');
                }}
              />
            ) : (
              <>
                <FieldLabel>{label}</FieldLabel>
                <Typography sx={{ fontWeight: 700, fontSize: 15, overflowWrap: 'anywhere' }}>{value ?? 'Neuvedeno'}</Typography>
              </>
            )}
          </Row>
        ))}
      </Box>
      <Quiet>Jméno a další údaje opraví recepce.</Quiet>
    </Section>
  );
}

export function ChildrenCard({ items, onOpen }: { items: PortalChild[]; onOpen: (id: string) => void }) {
  return (
    <Section id="portal-children" title="Moje děti">
      {items.length > 0 && (
        <Box component="ul" sx={plainList}>
          {items.map((child) => (
            <Row
              key={child.id}
              action={<Button variant="outlined" onClick={() => onOpen(child.id)} aria-label={`Otevřít ${child.givenName} ${child.familyName}`} sx={ghostSx(44)}>Otevřít</Button>}
            >
              <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{child.givenName} {child.familyName}</Typography>
              <Quiet>{ageText(child.age)}{child.age >= 17 ? ` · přístup máte do ${longDay(child.accessUntil)}, pak je zletilé` : ''}</Quiet>
            </Row>
          ))}
        </Box>
      )}
      <Quiet>{items.length === 0 ? 'Chcete tu vidět i termíny a výsledky svého dítěte? Přístup vám po ověření přidá recepce.' : 'Další dítě vám po ověření přidá recepce.'}</Quiet>
    </Section>
  );
}

/** Set the first password, or change it. */
export function PasswordCard({ token, hasPassword, onPasswordSet }: { token: string; hasPassword: boolean; onPasswordSet: () => void }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ severity: 'success' | 'warning'; text: string } | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const wrong = hasPassword && current === '' ? 'Zadejte prosím současné heslo.' : passwordComplaint(password, again);
    if (wrong !== null) {
      setNotice({ severity: 'warning', text: wrong });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      if (hasPassword) await changePortalPassword(token, current, password);
      else await setPortalPassword(token, password);
      setCurrent('');
      setPassword('');
      setAgain('');
      setOpen(false);
      setNotice({ severity: 'success', text: hasPassword ? 'Heslo je změněné.' : 'Heslo je nastavené. Příště se přihlásíte e-mailem a tímto heslem.' });
      onPasswordSet();
    } catch (error) {
      setNotice({ severity: 'warning', text: error instanceof PortalAuthError ? error.message : 'Heslo se nepodařilo uložit.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel labelledBy="portal-password" sx={hasPassword ? undefined : { borderColor: BRAND.accentEdge }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 180 }}>
          <PanelTitle id="portal-password">{hasPassword ? 'Heslo' : 'Nastavte si heslo'}</PanelTitle>
          <Quiet>{hasPassword ? 'Přihlašujete se e-mailem a heslem.' : 'Příště se přihlásíte e-mailem a heslem, bez odkazu.'}</Quiet>
        </Box>
        {!open && (
          <Button variant="outlined" onClick={() => { setOpen(true); setNotice(null); }} sx={ghostSx(44)}>{hasPassword ? 'Změnit heslo' : 'Nastavit heslo'}</Button>
        )}
      </Box>
      {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
      {open && (
        <Box component="form" onSubmit={(event) => { void submit(event); }} noValidate sx={{ display: 'grid', gap: 1.5 }}>
          {hasPassword && (
            <TextField label="Současné heslo" type="password" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} fullWidth />
          )}
          <NewPasswordFields password={password} again={again} onPassword={setPassword} onAgain={setAgain} />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button type="submit" variant="contained" disabled={busy} sx={ctaSx(46)}>{busy ? 'Ukládám…' : 'Uložit heslo'}</Button>
            <Button variant="outlined" onClick={() => { setOpen(false); setNotice(null); }} sx={ghostSx(46)}>Zrušit</Button>
          </Box>
        </Box>
      )}
    </Panel>
  );
}

/**
 * Where to turn when self-service cannot do it: the clinic's own telephone,
 * e-mail and address, read from Nastavení — nothing is written into the page,
 * and only what the clinic has filled in is shown.
 */
export function ClinicContactCard({ clinic }: { clinic: PublicClinic | null }) {
  const helpText = useSlotText('formulare.portal.help');
  if (clinic === null) return null;
  const phone = clinic.phone.trim();
  const email = clinic.email.trim();
  const address = clinic.address.trim();
  if (phone === '' && email === '' && address === '') return null;

  const line = { display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 44 } as const;
  const link = { color: 'inherit', fontWeight: 600, textDecoration: 'none', display: 'flex', alignItems: 'center', minHeight: 44, flex: 1, overflowWrap: 'anywhere' } as const;

  return (
    <Panel labelledBy="portal-help">
      <PanelTitle id="portal-help">Potřebujete pomoc?</PanelTitle>
      <Quiet>{helpText}</Quiet>
      <Box sx={{ display: 'flex', flexDirection: 'column' }}>
        {phone !== '' && <Box sx={line}><PhoneOutlined sx={{ color: LABEL_COLOR }} /><Typography component="a" href={telHref(phone)} sx={link}>{phone}</Typography></Box>}
        {email !== '' && <Box sx={line}><EmailOutlined sx={{ color: LABEL_COLOR }} /><Typography component="a" href={`mailto:${email}`} sx={link}>{email}</Typography></Box>}
        {address !== '' && <Box sx={line}><PlaceOutlined sx={{ color: LABEL_COLOR }} /><Typography sx={{ fontWeight: 600 }}>{address}</Typography></Box>}
        {clinic.openingHours && <Typography sx={{ fontSize: 14, color: LABEL_COLOR, pl: 4.5 }}>{clinic.openingHours}</Typography>}
      </Box>
      {address !== '' && (
        <Box>
          <Button variant="outlined" href={mapsHref(address)} target="_blank" rel="noopener noreferrer" startIcon={<DirectionsOutlined />} sx={ghostSx(44)}>Navigovat</Button>
        </Box>
      )}
    </Panel>
  );
}

export function SignOutCard({ onSignOut, onSignOutEverywhere }: { onSignOut: () => void; onSignOutEverywhere: () => void }) {
  return (
    <Section id="portal-sign-out" title="Odhlášení">
      <Quiet>Na cizím počítači se vždy odhlaste. Odkaz do portálu je jen pro vás, nikomu ho neposílejte.</Quiet>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="outlined" onClick={onSignOut} startIcon={<LogoutOutlined sx={{ fontSize: 16 }} />} sx={ghostSx(44)}>Odhlásit</Button>
        <Button onClick={onSignOutEverywhere} sx={{ color: LABEL_COLOR, minHeight: 44 }}>Odhlásit všude</Button>
      </Box>
    </Section>
  );
}
