/*
 * Loga ordinace - the clinic's logo library. Upload once, then the e-mail designer and the layout of the
 * other e-mails pick from here ("Vybrat z knihovny"). Every change is saved at once.
 */
import { useRef, useState } from 'react';
import { Alert, Box, Button, IconButton, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { DeleteOutlined, Edit, Check } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BRAND_LOGOS_QUERY, brandLogosApi, nameFromFile, newLogoId } from '../../api/brandLogos';
import type { BrandLogo } from '../../api/brandLogos';
import { readImageFile } from '../../pages/settings/validity/designer/browserImages';
import { SettingsBoard } from '../../pages/settings/SettingsBoard';
import { TARGET_SX } from '../../ui/shelf';
import { LogoTile } from './LogoTile';

export default function LogoLibraryCard() {
  const qc = useQueryClient();
  const logos = useQuery({ queryKey: BRAND_LOGOS_QUERY, queryFn: brandLogosApi.list });
  const file = useRef<HTMLInputElement>(null);
  const [dark, setDark] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: brandLogosApi.save,
    onSuccess: (_, next) => { qc.setQueryData(BRAND_LOGOS_QUERY, next); setFailed(null); },
    onError: () => setFailed('Změnu se nepodařilo uložit. Zkuste to prosím znovu.'),
  });
  const upload = useMutation({
    mutationFn: async (picked: File) => {
      const keepAlpha = picked.type !== 'image/jpeg';
      const dataUrl = await readImageFile(picked, 1200, keepAlpha ? 'image/png' : 'image/jpeg');
      const url = await brandLogosApi.upload(dataUrl);
      return { id: newLogoId(), name: nameFromFile(picked.name), url } satisfies BrandLogo;
    },
    onSuccess: (logo) => save.mutate([...(logos.data ?? []), logo]),
    onError: () => setFailed('Logo se nepodařilo nahrát. Použijte obrázek PNG nebo JPG do 1,5 MB.'),
  });

  const list = logos.data ?? [];
  const rename = () => {
    if (editing === null) return;
    const name = editing.name.trim() || 'Logo';
    save.mutate(list.map((l) => (l.id === editing.id ? { ...l, name } : l)));
    setEditing(null);
  };

  return (
    <SettingsBoard id="admin-logos" title="Loga ordinace" hint="Nahrajete jednou, použijete v e-mailech i jinde">
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
        Logo nahrajte jednou sem. V editoru e-mailů a v rozložení ostatních e-mailů ho pak vyberete tlačítkem „Vybrat z knihovny“.
        Nejlépe PNG s průhledným pozadím.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
        <Button variant="contained" onClick={() => file.current?.click()} disabled={upload.isPending || save.isPending || !logos.isSuccess} sx={TARGET_SX}>
          {upload.isPending ? 'Nahrávám…' : 'Nahrát logo'}
        </Button>
        <Box sx={{ flex: 1 }} />
        <ToggleButtonGroup exclusive size="small" value={dark ? 'dark' : 'light'} onChange={(_, v: string | null) => { if (v !== null) setDark(v === 'dark'); }} aria-label="Podklad náhledu">
          <ToggleButton value="light" sx={TARGET_SX}>Světlý podklad</ToggleButton>
          <ToggleButton value="dark" sx={TARGET_SX}>Tmavý podklad</ToggleButton>
        </ToggleButtonGroup>
        <input ref={file} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload.mutate(f); }} />
      </Box>
      {failed !== null ? <Alert severity="error" sx={{ mb: 2 }}>{failed}</Alert> : null}
      {logos.isError ? <Alert severity="error">Knihovnu log se nepodařilo načíst. Obnovte stránku.</Alert> : null}
      {logos.isSuccess && list.length === 0 ? <Typography variant="body2" sx={{ color: 'text.secondary' }}>Zatím tu není žádné logo.</Typography> : null}
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))' }}>
        {list.map((l) => (
          editing?.id === l.id ? (
            <Box key={l.id} sx={{ display: 'grid', gap: 1 }}>
              <LogoTile url={l.url} name={l.name} dark={dark} />
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <TextField size="small" label="Název" value={editing.name} autoFocus fullWidth
                  onChange={(e) => setEditing({ id: l.id, name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setEditing(null); }} />
                <IconButton onClick={rename} aria-label="Uložit název" sx={TARGET_SX}><Check /></IconButton>
              </Box>
            </Box>
          ) : (
            <LogoTile key={l.id} url={l.url} name={l.name} dark={dark}>
              <Tooltip title="Přejmenovat"><IconButton size="small" onClick={() => setEditing({ id: l.id, name: l.name })} aria-label={`Přejmenovat ${l.name}`} sx={TARGET_SX}><Edit fontSize="small" /></IconButton></Tooltip>
              <Tooltip title="Odebrat z knihovny"><IconButton size="small" onClick={() => save.mutate(list.filter((x) => x.id !== l.id))} disabled={save.isPending} aria-label={`Odebrat ${l.name}`} sx={TARGET_SX}><DeleteOutlined fontSize="small" /></IconButton></Tooltip>
            </LogoTile>
          )
        ))}
      </Box>
      <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 1.5 }}>
        Odebrání logo jen schová z knihovny – e-maily, které ho už používají, ho zobrazují dál.
      </Typography>
    </SettingsBoard>
  );
}
