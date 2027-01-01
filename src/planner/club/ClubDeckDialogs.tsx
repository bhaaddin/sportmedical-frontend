/* What the panel under a club's calendar opens: the link for the club, the club's request, the players of a činnost. */
import { Close } from '@mui/icons-material';
import { Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';
import type { ClubOrderView } from '../../api/clubOrders';
import { ClubOrderDialog } from '../../components/clubs/order/ClubOrderDialog';
import type { PickSession } from '../../components/clubs/order/pickSession';
import { SendClubLink } from '../../components/clubs/orders/SendClubLink';
import type { ClubGroup } from './clubGroups';
import { ReadinessWindow } from './ReadinessWindow';

export type DeckDialog =
  | { kind: 'link'; order: ClubOrderView }
  | { kind: 'process'; order: ClubOrderView }
  | { kind: 'activity'; group: ClubGroup; activityId: string };

export default function ClubDeckDialogs({ dialog, clubName, onClose, onChanged, onEditTerms }: {
  dialog: DeckDialog; clubName: string; onClose: () => void; onChanged: () => void; onEditTerms: (session: PickSession) => void;
}) {
  switch (dialog.kind) {
    case 'activity':
      return <ReadinessWindow key={dialog.group.id} group={dialog.group} clubName={clubName} startAt={dialog.activityId} onClose={onClose} />;
    case 'process':
      return <ClubOrderDialog open onClose={onClose} processOrder={dialog.order} onSaved={onChanged} onEditTerms={onEditTerms} />;
    case 'link': {
      const title = dialog.order.status === 'Invited' ? 'Poslat odkaz znovu' : 'Připomenout klubu';
      return (
        <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="club-link-title" data-testid="club-link-dialog">
          <DialogTitle id="club-link-title" sx={{ pr: 8, fontWeight: 700 }}>{title}</DialogTitle>
          <IconButton aria-label="Zavřít" onClick={onClose} sx={{ position: 'absolute', right: 12, top: 10, width: 44, height: 44 }}><Close /></IconButton>
          <DialogContent><SendClubLink order={dialog.order} startOpen /></DialogContent>
        </Dialog>
      );
    }
  }
}
