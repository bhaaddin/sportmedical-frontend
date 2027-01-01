/*
 * The ONE main button of club planning (the deck's summary card, the command panel, the order overview, the
 * "Celá objednávka naplánována" card): "Uložit objednávku" while there is something to save - the check opens and
 * writes the order - and "Odeslat klubu" once the order on the screen is the saved one (its link and e-mail).
 */
import { usePlannerData } from '../../data/PlannerDataProvider';
import { usePlannerActions } from '../../state/PlannerStoreProvider';
import { PLANNER_TEXT } from '../../text';
import { usePlannerModelState } from '../context';

export function useOrderAction(): { saved: boolean; label: string; open: () => void } {
  const { source } = usePlannerData();
  const { order } = usePlannerModelState();
  const act = usePlannerActions();
  const saved = Boolean(order?.id) && source.hasUnsavedChanges?.() === false;
  return {
    saved,
    label: saved ? PLANNER_TEXT.guide.callout.send : PLANNER_TEXT.guide.callout.save,
    open: () => act.openDialog({ kind: saved ? 'publish' : 'finish' }),
  };
}
