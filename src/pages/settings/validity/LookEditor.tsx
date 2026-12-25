/*
 * How the reminder e-mail looks: five colours (a swatch you click, or a ready palette), the logo, the headline, the small
 * print, the button's words, and whether the three answer links are shown. One look for all three texts.
 */
import { Box, Button, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material';
import type { EmailLook } from '../../../api/validity';
import { MUTED_SX, TARGET_SX } from '../../../ui/shelf';
import { LOOK_COLORS, PALETTES, isHex } from './validityModel';
import type { LookColorKey } from './validityModel';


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
  errors: Record<string, string>;
}

/** The look fields; the e-mail preview next to them belongs to EmailDesigner, which shows look and text together. */
export function LookFields({ look, original, onChange, errors }: Props) {
  const applyPalette = (colors: Pick<EmailLook, LookColorKey>) => onChange(colors);
  const originalColors = Object.fromEntries(LOOK_COLORS.map((c) => [c.key, original[c.key]])) as Pick<EmailLook, LookColorKey>;

  return (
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
  );
}
