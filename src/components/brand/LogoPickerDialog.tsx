import { useState } from 'react';
import { Alert, Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Link as RouterLink } from 'react-router-dom';
import { BRAND_LOGOS_QUERY, brandLogosApi } from '../../api/brandLogos';
import { TARGET_SX } from '../../ui/shelf';
import { LogoTile } from './LogoTile';


/** Choose one logo from Loga ordinace. */
export function LogoPickerDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (url: string, name: string) => void }) {
  const [dark, setDark] = useState(false);
  const logos = useQuery({ queryKey: BRAND_LOGOS_QUERY, queryFn: brandLogosApi.list, enabled: open });
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Vybrat logo z knihovny</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2, flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{ color: 'text.secondary', flex: 1, minWidth: 200 }}>Podklad náhledu – ať vidíte, jak logo vyjde na světlé nebo tmavé hlavičce.</Typography>
          <ToggleButtonGroup exclusive size="small" value={dark ? 'dark' : 'light'} onChange={(_, v: string | null) => { if (v !== null) setDark(v === 'dark'); }}>
            <ToggleButton value="light" sx={TARGET_SX}>Světlý</ToggleButton>
            <ToggleButton value="dark" sx={TARGET_SX}>Tmavý</ToggleButton>
          </ToggleButtonGroup>
        </Box>
        {logos.isError ? <Alert severity="error">Knihovnu log se nepodařilo načíst. Zkuste to prosím znovu.</Alert> : null}
        {logos.data !== undefined && logos.data.length === 0 ? (
          <Alert severity="info">Knihovna je prázdná. Loga nahrajete v Nastavení → Údaje ordinace → Loga ordinace.</Alert>
        ) : null}
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
          {(logos.data ?? []).map((l) => (
            <ButtonBase key={l.id} onClick={() => { onPick(l.url, l.name); onClose(); }} sx={{ display: 'block', textAlign: 'left', borderRadius: 2 }} aria-label={`Použít logo ${l.name}`}>
              <LogoTile url={l.url} name={l.name} dark={dark} />
            </ButtonBase>
          ))}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button component={RouterLink} to="/admin" sx={TARGET_SX}>Spravovat loga</Button>
        <Button onClick={onClose} sx={TARGET_SX}>Zavřít</Button>
      </DialogActions>
    </Dialog>
  );
}
