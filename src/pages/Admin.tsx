/*
 * Údaje ordinace a veřejný web (route: /admin) - who the clinic is, and what
 * of it the public sees on the booking pages. The company (legal name, IČO,
 * bank account) is not here: it goes on the invoices and has one screen,
 * Firma a faktury.
 */
import { useState, useEffect } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { COMPANY_SETTINGS_PATH } from '../api/companySettings';
import {
  Box, Typography, Grid, Switch, TextField, Button, Snackbar, Alert, Stack,
} from '@mui/material';
import { Email, ContactPhone, LocationOn } from '@mui/icons-material';
import LogoLibraryCard from '../components/brand/LogoLibraryCard';
import { OPENING_HOURS_MAX_LENGTH, PUBLIC_CLINIC_KEYS, readSettings, saveSettings } from '../api/clinicSettings';
import { normalizeBase, resetPublicSiteBase } from '../components/clubs/orders/absoluteLink';
import { SettingsScreen } from './settings/SettingsFrame';
import { SettingsBoard } from './settings/SettingsBoard';
import { usePermission } from '../auth/usePermission';

/* ─────────────────────────────────────────── */
/*  TOGGLE COMPONENT                           */
/* ─────────────────────────────────────────── */
function Toggle({ checked, onChange, label, description }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; description?: string;
}) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <Box>
        <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
        {description && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{description}</Typography>
        )}
      </Box>
      <Switch checked={checked} onChange={e => onChange(e.target.checked)} />
    </Stack>
  );
}

/* ─────────────────────────────────────────── */
/*  PUBLIC DETAILS PAGE                        */
/* ─────────────────────────────────────────── */
/** Text compared without regard to extra spaces. */
const squeeze = (v: string): string => v.trim().replace(/\s+/g, ' ');

export default function Admin() {
  const [saved, setSaved] = useState(false);

  /*
   * Empty, not plausible.
   *
   * This screen used to open with "+420 XXX XXX XXX", an address of
   * a made-up street address and an e-mail nobody had chosen -- and since
   * nothing was ever loaded or saved, those invented values were what the
   * owner saw every time he opened it. A blank field asks to be filled in; a
   * plausible one gets left alone.
   */
  const [pub, setPub] = useState({
    siteName: '',
    contactEmail: '',
    contactPhone: '',
    contactAddress: '',
    contactCity: '',
    parkingInfo: '',
    entranceInfo: '',
    openingHours: '',
    siteUrl: '',
    enableBooking: true,
  });

  /* What the validity e-mails carry drawn in, as it was read: when a save changes it, they are drawn again. */
  const [loadedCard, setLoadedCard] = useState<{ address: string; other: string } | null>(null);
  const [mapNote, setMapNote] = useState<{ severity: 'success' | 'warning' | 'info' | 'error'; text: string } | null>(null);
  const mayRedrawEmails = usePermission('communication.manage');

  const updatePub = <K extends keyof typeof pub>(key: K, val: (typeof pub)[K]) =>
    setPub(p => ({ ...p, [key]: val }));

  /*
   * Whether what is stored has been read. Until it has, the fields hold the
   * blanks above, and saving them would write '' over the clinic's name and
   * contacts - and switch online booking back on - on the public booking pages.
   */
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  /*
   * What is actually stored, read on open.
   *
   * Until 21. 9. 2026 this screen read nothing and wrote nothing: every field
   * came from the state above and `handleSave` set a flag that showed a green
   * "Uloženo". The owner configured his clinic, was told it had worked, and
   * nothing had been saved. That is worse than a screen that does not exist.
   */
  useEffect(() => {
    let abandoned = false;

    readSettings(Object.values(PUBLIC_CLINIC_KEYS))
      .then((stored) => {
        if (abandoned) return;

        setPub((previous) => ({
          ...previous,
          siteName: stored[PUBLIC_CLINIC_KEYS.name] ?? previous.siteName,
          contactEmail: stored[PUBLIC_CLINIC_KEYS.email] ?? previous.contactEmail,
          contactPhone: stored[PUBLIC_CLINIC_KEYS.phone] ?? previous.contactPhone,
          contactAddress: stored[PUBLIC_CLINIC_KEYS.address] ?? previous.contactAddress,
          contactCity: stored[PUBLIC_CLINIC_KEYS.city] ?? previous.contactCity,
          parkingInfo: stored[PUBLIC_CLINIC_KEYS.parking] ?? previous.parkingInfo,
          entranceInfo: stored[PUBLIC_CLINIC_KEYS.entrance] ?? previous.entranceInfo,
          openingHours: stored[PUBLIC_CLINIC_KEYS.openingHours] ?? previous.openingHours,
          siteUrl: stored[PUBLIC_CLINIC_KEYS.siteUrl] ?? previous.siteUrl,
          enableBooking: (stored[PUBLIC_CLINIC_KEYS.bookingEnabled] ?? 'true') !== 'false',
        }));
        setLoadedCard({ address: squeeze(stored[PUBLIC_CLINIC_KEYS.address] ?? ''), other: squeeze(`${stored[PUBLIC_CLINIC_KEYS.name] ?? ''}|${stored[PUBLIC_CLINIC_KEYS.openingHours] ?? ''}`) });
        setLoaded(true);
      })
      .catch(() => {
        if (!abandoned) setLoadFailed(true);
      });

    return () => { abandoned = true; };
  }, []);

  const [saveFailed, setSaveFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /* Empty is allowed (club links then use this app's own address); anything else must read as a web address. */
  const siteUrlInvalid = pub.siteUrl.trim() !== '' && normalizeBase(pub.siteUrl) === '';

  /* The server stores any text as the contact e-mail (measured: "not-an-email" was accepted), and the public pages print it. */
  const emailInvalid = pub.contactEmail.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pub.contactEmail.trim());

  const handleSave = async () => {
    if (emailInvalid) {
      setSaveFailed('E-mail pro pacienty není platný. Zadejte jej například ve tvaru recepce@priklad.cz.');
      return;
    }
    if (siteUrlInvalid) {
      setSaveFailed('Veřejná adresa webu není platná. Zadejte ji například ve tvaru https://www.priklad.cz.');
      return;
    }
    setSaving(true);
    setSaveFailed(null);

    try {
      await saveSettings({
        [PUBLIC_CLINIC_KEYS.name]: pub.siteName.trim(),
        [PUBLIC_CLINIC_KEYS.email]: pub.contactEmail.trim(),
        [PUBLIC_CLINIC_KEYS.phone]: pub.contactPhone.trim(),
        [PUBLIC_CLINIC_KEYS.address]: pub.contactAddress.trim(),
        [PUBLIC_CLINIC_KEYS.city]: pub.contactCity.trim(),
        [PUBLIC_CLINIC_KEYS.parking]: pub.parkingInfo.trim(),
        [PUBLIC_CLINIC_KEYS.entrance]: pub.entranceInfo.trim(),
        [PUBLIC_CLINIC_KEYS.openingHours]: pub.openingHours.trim(),
        [PUBLIC_CLINIC_KEYS.siteUrl]: normalizeBase(pub.siteUrl),
        [PUBLIC_CLINIC_KEYS.bookingEnabled]: pub.enableBooking ? 'true' : 'false',
      });

      resetPublicSiteBase();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      const card = { address: squeeze(pub.contactAddress), other: squeeze(`${pub.siteName}|${pub.openingHours}`) };
      const newAddress = loadedCard !== null && card.address !== loadedCard.address;
      if (newAddress || (loadedCard !== null && card.other !== loadedCard.other)) {
        setLoadedCard(card);
        if (mayRedrawEmails) {
          setMapNote({ severity: 'info', text: newAddress ? 'Adresa se změnila – kreslím novou mapu do e-mailů o platnosti prohlídky…' : 'Obnovuji e-maily o platnosti prohlídky podle nových údajů…' });
          try {
            const { refreshEmailMap, mapOutcomeText } = await import('./settings/validity/refreshMap');
            const outcome = await refreshEmailMap();
            setMapNote(newAddress ? mapOutcomeText(outcome.map) : outcome.rebuilt ? { severity: 'success', text: 'Uložené e-maily mají nové údaje ordinace.' } : null);
          } catch {
            setMapNote({ severity: 'error', text: 'Údaje jsou uložené, ale e-maily o platnosti se nepodařilo překreslit. Stane se to samo při dalším otevření Nastavení → Platnost prohlídek.' });
          }
        }
      }
    } catch {
      // Said out loud. The whole fault this replaces was a success message for
      // something that never happened.
      setSaveFailed('Nastavení se nepodařilo uložit. Zkuste to prosím znovu.');
    } finally {
      setSaving(false);
    }
  };

  const adornment = (icon: React.ReactNode) => (
    <Box sx={{ mr: 1, color: 'text.secondary', display: 'flex' }}>{icon}</Box>
  );

  return (
    <SettingsScreen
      title="Údaje ordinace"
      subtitle="Název, kontakty a otevírací doba, jak je vidí pacienti"
      aside={
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Typography sx={{ fontSize: 15, fontWeight: 600, color: 'text.primary' }}>{pub.siteName.trim() || '—'}</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.primary' }}>{pub.contactAddress.trim() || 'Adresa není vyplněná'}</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.primary' }}>
            {[pub.contactPhone.trim(), pub.contactEmail.trim()].filter(Boolean).join(' · ') || 'Kontakt není vyplněný'}
          </Typography>
          <Typography sx={{ fontSize: 14, color: 'text.primary' }}>{pub.openingHours.trim() || 'Otevírací doba není vyplněná'}</Typography>
          <Typography sx={{ fontSize: 14, fontWeight: 600, color: pub.enableBooking ? 'success.main' : 'text.primary' }}>
            {pub.enableBooking ? 'Online rezervace zapnuté' : 'Online rezervace vypnuté'}
          </Typography>
        </Box>
      }
      asideTitle="Tak to uvidí pacient"
      /* The server files these under "pub" (measured: "Veřejný web: název ordinace …"). */
      scope="pub"
      actions={
        <Button
          variant="contained"
          onClick={() => { void handleSave(); }}
          disabled={saving || !loaded}
          sx={{ minHeight: 44 }}
        >
          Uložit kontakty a rezervace
        </Button>
      }
    >
      <Alert
        severity="info"
        sx={{ mb: 3, flexWrap: 'wrap' }}
        action={
          <Button component={RouterLink} to={COMPANY_SETTINGS_PATH} color="inherit" variant="outlined" sx={{ minHeight: 44 }}>
            Firma a faktury
          </Button>
        }
      >
        Tady je to, co vidí pacient. Název firmy, IČO, DIČ, sídlo a účet pro faktury se vyplňují ve Firma a faktury.
      </Alert>

      {loadFailed && (
        <Alert severity="error" sx={{ mb: 3 }}>
          Uložené kontakty se nepodařilo načíst. Obnovte stránku — dokud se nenačtou,
          nelze je uložit, aby se uložené údaje nepřepsaly prázdnými.
        </Alert>
      )}

      {/* — Section: Contact — */}
      <Box sx={{ mt: 3 }}>
      <SettingsBoard id="admin-contacts" title="Kontaktní údaje" hint="Co pacient vidí na veřejných stránkách objednání">
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5 }}>
          Co pacient vidí na veřejných stránkách objednání.
        </Typography>
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth label="Název ordinace" value={pub.siteName}
              onChange={e => updatePub('siteName', e.target.value)}
              helperText="Vidí ho pacienti v e-mailech a při online objednání. Název firmy pro faktury je ve Firma a faktury." />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label="Email" value={pub.contactEmail}
              onChange={e => updatePub('contactEmail', e.target.value)}
              error={emailInvalid}
              helperText={emailInvalid ? 'Zadejte e-mail ve tvaru recepce@priklad.cz.' : undefined}
              slotProps={{ input: { startAdornment: adornment(<Email fontSize="small" />) } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label="Telefon" value={pub.contactPhone}
              onChange={e => updatePub('contactPhone', e.target.value)}
              slotProps={{ input: { startAdornment: adornment(<ContactPhone fontSize="small" />) } }} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth label="Adresa" value={pub.contactAddress}
              onChange={e => updatePub('contactAddress', e.target.value)}
              slotProps={{ input: { startAdornment: adornment(<LocationOn fontSize="small" />) } }} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label="Město / čtvrť" value={pub.contactCity}
              onChange={e => updatePub('contactCity', e.target.value)}
              placeholder="Praha 4 · Michle"
              helperText="Krátce do hlavičky e-mailů o platnosti prohlídky." />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label="Parkování / MHD" value={pub.parkingInfo}
              onChange={e => updatePub('parkingInfo', e.target.value)}
              placeholder="Parkování v garážích · metro C 5 minut pěšky"
              helperText="Zobrazí se v patičce e-mailů vedle mapy." />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth multiline label="Kudy ke vchodu" value={pub.entranceInfo}
              onChange={e => updatePub('entranceInfo', e.target.value)}
              placeholder="Vchod je z ulice Příkladná, druhé dveře vlevo"
              helperText="Zobrazí se u mapy v e-mailech rezervace. Prázdné se v e-mailu vynechá." />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth label="Otevírací doba (text pro web)" value={pub.openingHours}
              onChange={e => updatePub('openingHours', e.target.value)}
              placeholder="Po–Pá 8:00–18:00 · So 8:00–12:00"
              helperText={`Zobrazí se v patičce a na stránkách objednání. ${pub.openingHours.length}/${OPENING_HOURS_MAX_LENGTH}`}
              slotProps={{ htmlInput: { maxLength: OPENING_HOURS_MAX_LENGTH } }} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth label="Veřejná adresa webu" value={pub.siteUrl}
              onChange={e => updatePub('siteUrl', e.target.value)}
              placeholder="https://www.priklad.cz"
              error={siteUrlInvalid}
              helperText={siteUrlInvalid
                ? 'Zadejte adresu ve tvaru https://www.priklad.cz.'
                : 'Z této adresy se tvoří odkazy pro kluby a sportovce (formulář objednávky, registrace). Prázdné = adresa tohoto programu.'}
              slotProps={{ htmlInput: { inputMode: 'url', autoCapitalize: 'none' } }} />
          </Grid>
        </Grid>
      </SettingsBoard>
      </Box>

      {/* — Section: Logos — saved on their own, each change at once */}
      <Box sx={{ mt: 3 }}>
        <LogoLibraryCard />
      </Box>

      {/* — Section: Online booking — */}
      <Box sx={{ mt: 3 }}>
      <SettingsBoard id="admin-booking" title="Online rezervace">
        <Toggle checked={pub.enableBooking} onChange={v => updatePub('enableBooking', v)}
          label="Rezervace online" description="Klienti mohou rezervovat termíny online" />
      </SettingsBoard>
      </Box>

      {mapNote !== null ? (
        <Alert severity={mapNote.severity} onClose={() => setMapNote(null)} sx={{ mt: 3 }} data-testid="admin-map-note">{mapNote.text}</Alert>
      ) : null}

      {/* Snackbar */}
      <Snackbar open={saved} autoHideDuration={3000} onClose={() => setSaved(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity="success" variant="filled">Nastavení uloženo!</Alert>
      </Snackbar>

      {/* The other half of the same truth. A screen that can say "uloženo" has
          to be able to say the opposite, or the green message means nothing. */}
      <Snackbar open={saveFailed !== null} autoHideDuration={6000} onClose={() => setSaveFailed(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity="error" variant="filled">{saveFailed}</Alert>
      </Snackbar>
    </SettingsScreen>
  );
}
