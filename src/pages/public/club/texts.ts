import { czk } from '../../../components/public/brand';

/*
 * Wording of the term calendar and the success screen's calendar line. Each one is a slot in
 * Média a texty → Formuláře (club-registration section); until the registry lists them (or the
 * clinic edits them) these Czech defaults are shown.
 */
export const CAL_DEFAULTS = {
  'formulare.club-reg.cal.hint': 'Dny s volnými termíny jsou zvýrazněné. Klepněte na den a pak vyberte čas.',
  'formulare.club-reg.cal.free.1': '{n} volný',
  'formulare.club-reg.cal.free.2': '{n} volné',
  'formulare.club-reg.cal.free.5': '{n} volných',
  'formulare.club-reg.cal.busy': 'obsazeno',
  'formulare.club-reg.cal.today': 'dnes',
  'formulare.club-reg.cal.pickday': 'Vyberte den v kalendáři.',
  'formulare.club-reg.cal.times': 'Volné časy — {day}',
  'formulare.club-reg.cal.reserved': 'Klub rezervoval: {days}',
  'formulare.club-reg.done.calendar': 'Váš termín uvidí i ordinace v kalendáři.',
  'formulare.club-reg.done.email': 'Potvrzení posíláme na {email}.',
  'formulare.club-reg.done.email.next': 'Najdete v něm odkaz, přes který před návštěvou doplníte podklady nebo změníte termín.',
  'formulare.club-reg.done.ics': 'Přidat do kalendáře',
  'formulare.club-reg.done.register.line': 'Vyplňte údaje a dotazník před návštěvou, na místě už nic nevypisujete.',
  'formulare.club-reg.done.register': 'Dokončit registraci',
  'formulare.club-reg.done.manage': 'Změnit nebo zrušit termín',
  /* Etapa 12, "Ceny doplnit všude": the price beside every činnost, and who pays it. */
  'formulare.club-reg.price.club': 'hradí klub',
  'formulare.club-reg.price.none': 'bez ceny',
  'formulare.club-reg.price.label': 'Cena',
} as const;

export const CAL_KEYS = Object.keys(CAL_DEFAULTS) as (keyof typeof CAL_DEFAULTS)[];
export type CalTexts = Record<keyof typeof CAL_DEFAULTS, string>;

/** The slot text when there is one, else the default above. */
export function withCalDefaults(texts: Partial<Record<string, string>>): CalTexts {
  const out = {} as CalTexts;
  for (const key of CAL_KEYS) out[key] = (texts[key] ?? '').trim() !== '' ? (texts[key] as string) : CAL_DEFAULTS[key];
  return out;
}

/**
 * The price beside a činnost as the athlete reads it: "1 200 Kč", "1 200 Kč · hradí klub" when the
 * club is invoiced, "bez ceny" when the činnost has none. The number is the server's; nothing is computed.
 */
export function priceLabel(unitPriceCzk: number | null | undefined, paysClub: boolean, t: CalTexts): string {
  const price = czk(unitPriceCzk) ?? t['formulare.club-reg.price.none'];
  return paysClub ? `${price} · ${t['formulare.club-reg.price.club']}` : price;
}

/** "1 volný", "3 volné", "12 volných". */
export function freeText(n: number, t: CalTexts): string {
  const pattern = n === 1 ? t['formulare.club-reg.cal.free.1'] : n >= 2 && n <= 4 ? t['formulare.club-reg.cal.free.2'] : t['formulare.club-reg.cal.free.5'];
  return pattern.replace('{n}', String(n));
}
