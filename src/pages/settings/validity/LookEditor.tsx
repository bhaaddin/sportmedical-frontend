/*
 * How the reminder e-mail looks: five colours (a swatch you click, or a ready palette), the logo, the headline, the small
 * print, the button's words, and whether the three answer links are shown. The e-mail itself is drawn next to the fields
 * (below them on a phone) from the UNSAVED look, a moment after the last change.
 */
import { useEffect, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { validityApi } from '../../../api/validity';
import type { EmailLook, RenderedStep, ValidityStep } from '../../../api/validity';
import { errorText } from '../../../components/booking/errorText';
import { HtmlPreview } from '../../../components/messages/HtmlPreview';
import { MUTED_SX, TARGET_SX } from '../../../ui/shelf';
import { LOOK_COLORS, PALETTES, isHex } from './validityModel';
import type { LookColorKey } from './validityModel';

const PREVIEW_DELAY_MS = 600;

function Swatch({ label, value, error, onChange }: { label: string; value: string; error?: string; onChange: (hex: string) => void }) {
  const valid = isHex(value);
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '44px minmax(0, 1fr) 112px', gap: 1.5, alignItems: 'center' }}>
      <Box
        component="input"
        type="color"
        aria-label={label}
        value={valid ? value.toLowerCase() : '#000000'}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value.toUpperCase())}
        sx={{ width: 44, height: 44, p: 0, border: '1px solid', borderColor: 'divider', borderRadius: 1.5, bgcolor: 'transparent', cursor: 'pointer' }}
      />
      <Typography sx={{ fontWeight: 600 }}>{label}</Typography>
      <TextField
        size="small"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={error !== undefined}
        helperText={error}
        slotProps={{ htmlInput: { 'aria-label': `${label} (kód barvy)`, maxLength: 7, style: { fontFamily: 'monospace' } } }}
      />
    </Box>
  );
}

interface Props {
  look: EmailLook;
  original: EmailLook;
  onChange: (patch: Partial<EmailLook>) => void;
  /** The step the sample e-mail is drawn from. */
  step: ValidityStep | undefined;
  errors: Record<string, string>;
}

export function LookEditor({ look, original, onChange, step, errors }: Props) {
  const { t } = useTranslation();
  const [wide, setWide] = useState(true);
  const [preview, setPreview] = useState<RenderedStep | null>(null);
  const mutation = useMutation({ mutationFn: (args: { step: ValidityStep; look: EmailLook }) => validityApi.preview(args.step, args.look), onSuccess: setPreview });
  const { mutate: refresh } = mutation;

  const colorsOk = LOOK_COLORS.every((c) => isHex(look[c.key]));
  const lookJson = JSON.stringify(look);
  useEffect(() => {
    if (step === undefined || !colorsOk) return undefined;
    const timer = window.setTimeout(() => refresh({ step, look: JSON.parse(lookJson) as EmailLook }), PREVIEW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [step, lookJson, colorsOk, refresh]);

  const applyPalette = (colors: Pick<EmailLook, LookColorKey>) => onChange(colors);
  const originalColors = Object.fromEntries(LOOK_COLORS.map((c) => [c.key, original[c.key]])) as Pick<EmailLook, LookColorKey>;

  return (
    <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0,1fr) minmax(0,1fr)' }, alignItems: 'start' }}>
      <Stack spacing={2.5}>
        <Box>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>Barvy</Typography>
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mb: 2 }} role="group" aria-label="Hotové palety">
            <Button size="small" variant="outlined" onClick={() => applyPalette(originalColors)} sx={TARGET_SX}>Původní</Button>
            {PALETTES.map((p) => (
              <Button key={p.id} size="small" variant="outlined" onClick={() => applyPalette(p.look)} sx={{ ...TARGET_SX, gap: 1 }}>
                <Box aria-hidden component="span" sx={{ width: 14, height: 14, borderRadius: '50%', display: 'inline-block', border: '1px solid', borderColor: 'divider', bgcolor: p.look.brandColor }} />
                {p.label}
              </Button>
            ))}
          </Stack>
          <Stack spacing={1.25}>
            {LOOK_COLORS.map((c) => (
              <Swatch key={c.key} label={c.label} value={look[c.key]} error={errors[c.key]} onChange={(hex) => onChange({ [c.key]: hex })} />
            ))}
          </Stack>
        </Box>

        <TextField label="Velký nápis nahoře" value={look.headerTitle} onChange={(e) => onChange({ headerTitle: e.target.value })} fullWidth />
        <TextField
          label="Logo (odkaz na obrázek)"
          placeholder="https://… (nepovinné)"
          value={look.logoUrl ?? ''}
          onChange={(e) => onChange({ logoUrl: e.target.value })}
          error={errors.logoUrl !== undefined}
          helperText={errors.logoUrl}
          fullWidth
        />
        <TextField label="Patička" value={look.footerText} onChange={(e) => onChange({ footerText: e.target.value })} fullWidth multiline minRows={2} />
        <TextField label="Text tlačítka" value={look.bookButtonText} onChange={(e) => onChange({ bookButtonText: e.target.value })} fullWidth />
        <Box>
          <FormControlLabel
            control={<Switch checked={look.showAnswerLinks} onChange={(e) => onChange({ showAnswerLinks: e.target.checked })} />}
            label="Zobrazit odkazy Už mám termín, Absolvoval a Odhlásit"
            sx={{ minHeight: 44, alignItems: 'center' }}
          />
          <Typography variant="body2" sx={MUTED_SX}>Klient jimi sám zastaví další připomínky. Odpověď se vždy potvrdí kliknutím na stránce.</Typography>
        </Box>
      </Stack>

      <Box sx={{ minWidth: 0, position: { lg: 'sticky' }, top: { lg: 0 } }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>Takhle e-mail přijde</Typography>
          <ToggleButtonGroup size="small" exclusive value={wide ? 'wide' : 'narrow'} onChange={(_, v: string | null) => { if (v !== null) setWide(v === 'wide'); }} aria-label="Šířka náhledu">
            <ToggleButton value="narrow" sx={{ minHeight: 44, px: 2 }}>Telefon</ToggleButton>
            <ToggleButton value="wide" sx={{ minHeight: 44, px: 2 }}>Počítač</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        {step === undefined ? (
          <Alert severity="info">Náhled se ukáže, jakmile bude aspoň jeden krok připomínek.</Alert>
        ) : preview !== null ? (
          <Box data-testid="look-preview" sx={{ mx: 'auto', width: '100%', maxWidth: wide ? '100%' : 375 }}>
            <HtmlPreview html={preview.html} title="Náhled e-mailu" height={560} dark />
          </Box>
        ) : (
          <Typography variant="body2" sx={MUTED_SX}>{mutation.isError ? 'Náhled se nepodařilo připravit.' : 'Připravuji náhled…'}</Typography>
        )}
        {mutation.error != null ? <Alert severity="warning" sx={{ mt: 1 }}>{errorText(mutation.error, t)}</Alert> : null}
      </Box>
    </Box>
  );
}
