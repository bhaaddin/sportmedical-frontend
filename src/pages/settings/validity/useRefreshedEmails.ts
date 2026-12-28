import { useEffect, useRef } from 'react';
import type { PublicClinic } from '../../../api/clinicSettings';

/*
 * Safety net for the saved e-mails: when they were drawn for another address, name or opening hours (changed somewhere this
 * page did not see) or the last map failed, they are drawn again once, in the background.
 */
export function useRefreshedEmails(designed: boolean | undefined, clinic: PublicClinic | undefined, onDone: (message: string | null) => void): void {
  const checked = useRef(false);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    if (checked.current || designed !== true || clinic === undefined) return;
    checked.current = true;
    void (async () => {
      const { mapOutcomeText, needsRefresh, readEmailMapRecord, refreshEmailMap } = await import('./refreshMap');
      if (!needsRefresh(await readEmailMapRecord().catch(() => null), { address: clinic.address, name: clinic.name, hours: clinic.openingHours ?? '' })) return;
      const outcome = await refreshEmailMap();
      done.current(!outcome.rebuilt ? null : outcome.map.state === 'ok' ? 'Uložené e-maily jsou obnovené podle aktuálních údajů ordinace.' : mapOutcomeText(outcome.map).text);
    })().catch(() => undefined);
  }, [designed, clinic]);
}
