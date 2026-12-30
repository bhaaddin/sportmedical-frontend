/*
 * Which clinic details an e-mail really shows. The map, the opening hours and the parts that are left out leave no trace in the
 * saved document, so the e-mail is drawn once with every detail standing for itself, and what can be read in it is what
 * it needs. The list is saved with the e-mail: the server sends none while one of them is empty (ClinicDetails.cs).
 */
import { CLINIC_FIELDS, clinicFieldsIn } from '../clinicGaps';
import type { ClinicField } from '../clinicGaps';
import type { ClinicInfo } from './clinicInfo';
import type { ImageSource, RenderResult } from './emailRender';

const PROBE: ClinicInfo = {
  name: '{{klinika.nazev}}', phone: '{{klinika.telefon}}', email: '{{klinika.email}}', address: '{{klinika.adresa}}', city: '{{klinika.mesto}}',
  parking: '{{klinika.parkovani}}', entrance: '{{klinika.vchod}}', hoursText: '{{klinika.hodiny}}', hours: [['{{klinika.hodiny}}', '']],
};
const PICTURES: ImageSource = { icon: () => '', monogram: () => '', map: () => PROBE.address };

export function neededDetails(draw: (clinic: ClinicInfo, images: ImageSource) => RenderResult, subject: string): ClinicField[] {
  return clinicFieldsIn(draw(PROBE, PICTURES).html + subject);
}

/** The document with the list the server reads. */
export const withNeeds = (html: string, needed: readonly ClinicField[]): string => {
  if (needed.length === 0) return html;
  const note = `<!--needs:${CLINIC_FIELDS.filter((f) => needed.includes(f.field)).map((f) => f.placeholder).join(',')}-->`;
  return html.includes('</body>') ? html.replace('</body>', `${note}</body>`) : html + note;
};
