import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';

/** A logo on a chequered ground, so a white or a transparent logo is still visible. */
export function LogoTile({ url, name, dark = false, children }: { url: string; name: string; dark?: boolean; children?: ReactNode }) {
  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0 }}>
      <Box
        sx={(t) => {
          const a = dark ? t.palette.grey[900] : t.palette.common.white;
          const b = dark ? t.palette.grey[800] : t.palette.grey[200];
          return {
            height: 96, display: 'grid', placeItems: 'center', p: 1.5, minWidth: 0,
            backgroundColor: a,
            backgroundImage: `linear-gradient(45deg, ${b} 25%, transparent 25%), linear-gradient(-45deg, ${b} 25%, transparent 25%), linear-gradient(45deg, transparent 75%, ${b} 75%), linear-gradient(-45deg, transparent 75%, ${b} 75%)`,
            backgroundSize: '16px 16px', backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
          };
        }}
      >
        <Box component="img" src={url} alt={name} sx={{ display: 'block', width: '100%', height: 72, objectFit: 'contain', minWidth: 0 }} />
      </Box>
      <Box sx={{ px: 1.5, py: 1, display: 'flex', alignItems: 'center', gap: 1, minHeight: 44 }}>
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{name}</Typography>
        {children}
      </Box>
    </Box>
  );
}
