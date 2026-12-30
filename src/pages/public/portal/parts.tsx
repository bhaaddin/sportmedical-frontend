/* Pieces every tab of the portal shares. */

import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { ARCHIVO, BRAND } from '../../../components/public/brand';
import { LABEL_COLOR, Panel, PanelTitle } from '../../../components/public/kit';

export const plainList = { listStyle: 'none', m: 0, p: 0 } as const;
/** A quiet text button in the site's dark orange. */
export const linkSx = { minHeight: 44, px: 1, color: '#A8560D', fontWeight: 600, fontSize: 14 } as const;

export function Section({ id, title, children, action }: { id: string; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Panel labelledBy={`${id}-title`}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, justifyContent: 'space-between', flexWrap: 'wrap', minHeight: 24 }}>
        <PanelTitle id={`${id}-title`}>{title}</PanelTitle>
        {action}
      </Box>
      {children}
    </Panel>
  );
}

const TONES = {
  accent: { bgcolor: '#FBEBD8', color: '#8A4708' },
  ok: { bgcolor: BRAND.successWash, color: BRAND.success },
  soon: { bgcolor: BRAND.warnWash, color: BRAND.warn },
  over: { bgcolor: '#FBE9E7', color: '#A3271B' },
  dark: { bgcolor: BRAND.ink, color: BRAND.accent },
  quiet: { bgcolor: BRAND.page, color: LABEL_COLOR },
} as const;
export type PillTone = keyof typeof TONES;

export function Pill({ children, tone = 'accent' }: { children: ReactNode; tone?: PillTone }) {
  return (
    <Box
      component="span"
      sx={{ display: 'inline-flex', alignItems: 'center', minHeight: 24, px: 1.25, borderRadius: 999, fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', ...TONES[tone] }}
    >
      {children}
    </Box>
  );
}

export function Quiet({ children }: { children: ReactNode }) {
  return <Typography sx={{ fontSize: 14, color: LABEL_COLOR, lineHeight: 1.55 }}>{children}</Typography>;
}

/** The one large line of a card: a day, a validity. */
export function Headline({ children }: { children: ReactNode }) {
  return (
    <Typography sx={{ fontFamily: ARCHIVO, fontWeight: 800, fontSize: { xs: 22, md: 26 }, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
      {children}
    </Typography>
  );
}

/** One line of a list: what it is, and its button at the end. */
export function Row({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Box
      component="li"
      sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1.25, borderTop: `1px solid ${BRAND.line}`, '&:first-of-type': { borderTop: 'none', pt: 0 }, '&:last-of-type': { pb: 0 } }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
      {action}
    </Box>
  );
}
