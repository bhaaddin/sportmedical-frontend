import { NavLink } from 'react-router-dom';
import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { BOOKING_EMAILS_PATH, CLUB_EMAILS_PATH, PORTAL_EMAILS_PATH } from '../bookingEmails/bookingKinds';

/** The parts of Komunikace: every e-mail in one list, and the groups with a designer of their own. */
const TABS = [
  { label: 'Všechny e-maily', to: '/nastaveni/zpravy' },
  { label: 'E-maily rezervace', to: BOOKING_EMAILS_PATH },
  { label: 'E-maily klubům', to: CLUB_EMAILS_PATH },
  { label: 'E-maily portálu', to: PORTAL_EMAILS_PATH },
  { label: 'Připomínky platnosti', to: '/nastaveni/platnost-prohlidek' },
] as const;

export function CommunicationTabs() {
  return (
    <Box component="nav" aria-label="Komunikace" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2, flexShrink: 0 }}>
      {TABS.map((tab) => (
        <Box
          key={tab.to}
          component={NavLink}
          to={tab.to}
          sx={(theme) => ({
            minHeight: 44, px: 2.25, display: 'inline-flex', alignItems: 'center', borderRadius: 999, border: `1px solid ${theme.palette.divider}`,
            color: theme.palette.text.primary, fontWeight: 700, fontSize: 14, textDecoration: 'none',
            '&:hover': { borderColor: theme.palette.primary.main },
            '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
            '&.active': { borderColor: theme.palette.primary.main, color: theme.palette.primary.main, bgcolor: alpha(theme.palette.primary.main, 0.12) },
          })}
        >
          {tab.label}
        </Box>
      ))}
    </Box>
  );
}
