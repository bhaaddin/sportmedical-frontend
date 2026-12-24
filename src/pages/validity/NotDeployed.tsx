import { Box, Typography } from '@mui/material';
import { EventRepeat } from '@mui/icons-material';
import { NOT_DEPLOYED_TEXT, NOT_DEPLOYED_TITLE } from './validityModel';

/** One calm state for a server that does not have the module yet. Never an error, never a crash. */
export function NotDeployed() {
  return (
    <Box
      role="status"
      data-testid="validity-not-deployed"
      sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1, py: 8, px: 2, color: 'text.secondary' }}
    >
      <EventRepeat sx={{ fontSize: 44, color: 'text.disabled' }} aria-hidden />
      <Typography component="p" sx={{ fontWeight: 700, color: 'text.primary', fontSize: 18 }}>{NOT_DEPLOYED_TITLE}</Typography>
      <Typography sx={{ maxWidth: 460 }}>{NOT_DEPLOYED_TEXT}</Typography>
    </Box>
  );
}
