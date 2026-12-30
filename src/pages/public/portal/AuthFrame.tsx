/*
 * The frame of the pages before the portal: signing in, a forgotten password, a
 * new one. From an iPad up a dark half says what the portal is good for and the
 * other half holds the form; a phone shows the form alone.
 */

import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import PublicLayout from '../PublicLayout';
import { ARCHIVO, BRAND } from '../../../components/public/brand';
import { FIT_NARROW, FIT_WIDE, PageTitle, PublicMain } from '../../../components/public/kit';
import { useSlotTexts } from '../../../site/useSlotTexts';

export default function AuthFrame({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  const txt = useSlotTexts(['formulare.portal.signin.headline', 'formulare.portal.signin.points'] as const);
  const points = txt['formulare.portal.signin.points'].split('\n').map((line) => line.trim()).filter(Boolean);
  return (
    <PublicLayout hidePortalLink noFooter>
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', [FIT_WIDE]: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' } }}>
        <Box
          component="aside"
          sx={{
            bgcolor: BRAND.ink, color: '#FFFFFF', minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', justifyContent: 'safe center', gap: 3,
            pl: { xs: 4, lg: '44px' }, pr: 4, py: 5, [FIT_NARROW]: { display: 'none' },
          }}
        >
          <Typography component="p" sx={{ m: 0, fontFamily: ARCHIVO, fontWeight: 800, fontSize: 'clamp(30px, 3.4vw, 46px)', letterSpacing: '-0.03em', lineHeight: 1.1, maxWidth: '12ch' }}>
            {txt['formulare.portal.signin.headline']}
          </Typography>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1.75 }}>
            {points.map((point) => (
              <Box component="li" key={point} sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, fontSize: 16, color: '#D5D9DE' }}>
                <Box aria-hidden="true" sx={{ width: 9, height: 9, flex: '0 0 9px', borderRadius: '50%', bgcolor: BRAND.accent }} />
                {point}
              </Box>
            ))}
          </Box>
        </Box>
        <PublicMain maxWidth={520} gap={2.5} sx={{ [FIT_WIDE]: { justifyContent: 'safe center' } }}>
          <PageTitle sub={sub}>{title}</PageTitle>
          {children}
        </PublicMain>
      </Box>
    </PublicLayout>
  );
}
