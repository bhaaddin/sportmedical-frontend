import { NavLink } from 'react-router-dom';
import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { usePermission } from '../../auth/usePermission';

/*
 * The module's own tabs: Přehled · Klienti · Import · Nastavení. Always visible at the top of every module screen,
 * so the way back is one click (the rail icon alone was not enough - the owner could not find the way back).
 */
const TABS = [
  { label: 'Přehled', to: '/platnost', end: true, manage: false },
  { label: 'Klienti', to: '/platnost/klienti', end: false, manage: false },
  { label: 'Import', to: '/platnost/import', end: false, manage: true },
  { label: 'Nastavení', to: '/nastaveni/platnost-prohlidek', end: false, manage: true },
] as const;

export function ValidityTabs() {
  const canManage = usePermission('communication.manage');

  return (
    <Box component="nav" aria-label="Platnost prohlídek" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2, flexShrink: 0 }}>
      {TABS.filter((tab) => canManage || !tab.manage).map((tab) => (
        <Box
          key={tab.to}
          component={NavLink}
          to={tab.to}
          end={tab.end}
          sx={(theme) => ({
            minHeight: 44,
            px: 2.25,
            display: 'inline-flex',
            alignItems: 'center',
            borderRadius: 999,
            border: `1px solid ${theme.palette.divider}`,
            color: theme.palette.text.primary,
            fontWeight: 700,
            fontSize: 14,
            textDecoration: 'none',
            '&:hover': { borderColor: theme.palette.primary.main },
            '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
            '&.active': {
              borderColor: theme.palette.primary.main,
              color: theme.palette.primary.main,
              bgcolor: alpha(theme.palette.primary.main, 0.12),
            },
          })}
        >
          {tab.label}
        </Box>
      ))}
    </Box>
  );
}
