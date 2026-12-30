/* How the patient card words the access to the portal, the patient's own and that of a child's representatives. */
import type { GuardianRelationship, PortalAccessState, PortalGuardian } from '../../api/patientPortal';
import { formatDateOnly, formatPragueDate, formatPragueDateTime } from '../../utils/time';

export const RELATIONSHIP: Record<GuardianRelationship, string> = { parent: 'Rodič', 'legal-guardian': 'Zákonný zástupce', other: 'Jiná pověřená osoba' };

export function accessLine(state: PortalAccessState): string {
  if (state.hasPassword) return state.lastLoginUtc === null ? 'Pacient má nastavené heslo.' : `Naposledy přihlášen ${formatPragueDate(state.lastLoginUtc)}.`;
  if (state.accessSentAtUtc !== null) return `Přístup odeslán ${formatPragueDateTime(state.accessSentAtUtc)}. Heslo si pacient zatím nenastavil.`;
  return state.hasAccount ? 'Pacient má osobní odkaz, heslo si zatím nenastavil.' : 'Pacient zatím do portálu přístup nemá.';
}

export function guardianLine(g: PortalGuardian, until: string | null): string {
  if (g.state === 'revoked') return `${RELATIONSHIP[g.relationship]} · přístup ukončen${g.revokedAtUtc === null ? '' : ` ${formatPragueDate(g.revokedAtUtc)}`}`;
  if (g.state === 'adult') return `${RELATIONSHIP[g.relationship]} · přístup skončil dovršením 18 let`;
  return `${RELATIONSHIP[g.relationship]} · přístup do ${until === null ? '18 let věku' : formatDateOnly(until)}`;
}
