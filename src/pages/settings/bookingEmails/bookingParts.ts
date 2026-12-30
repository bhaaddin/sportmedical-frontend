/* What the e-mails about an appointment and those to a club are put together from: the colours of one e-mail and the parts they share. */
import type { SectionDef } from '../validity/designer/designModel';

export const HEAD = "'Helvetica Neue',Helvetica,Arial,sans-serif";
export const BODY = "'Segoe UI',-apple-system,Roboto,Arial,sans-serif";
export const MANAGE = 'Změnit nebo zrušit termín';
export const PAPER = '#ffffff';

/** `deep` = behind the picture, `tone` = accent, `mid` = icons (readable on white and on a dark page), `panel` = the dark panel of a layout. */
export interface Tone { deep: string; onDeep: string; panel: string; tone: string; mid: string; pale: string; hi: string; ink: string; muted: string }

export type Texts = Record<string, string>;
export const part = (t: Tone, key: string, label: string, fields: Texts, more: Partial<SectionDef> = {}): SectionDef => ({ key, label, bg: PAPER, fg: t.ink, fields, ...more });

export const opening = (t: Tone, icon: string, fields: Texts): SectionDef => part(t, 'header', 'Úvod s logem a obrázkem', fields, { bg: t.deep, fg: t.onDeep, photo: true, icons: { badge: icon } });
export const button = (t: Tone, text: string): SectionDef => part(t, 'button', 'Tlačítko', { text }, { fg: PAPER, btn: t.tone });
export const manage = (t: Tone, title: string, text: string): SectionDef => part(t, 'manage', 'Změnit nebo zrušit termín', { title, text, btn: MANAGE });
export const bring = (t: Tone): SectionDef => part(t, 'bring', 'Co si vzít s sebou', {
  title: 'Co si vzít s sebou', b1: 'Kartičku zdravotní pojišťovny', b2: 'Nové lékařské zprávy, pokud nějaké máte', b3: 'Na zátěžový test sportovní oblečení a čistou obuv', b4: '', b5: '',
}, { card: t.pale, icons: { item: 'check' } });
export const finish = (t: Tone): SectionDef => part(t, 'finish', 'Dokončení registrace (jen když chybí)', {
  title: 'Dokončete prosím registraci', text: 'Chybí nám ještě pár Vašich údajů. Když je vyplníte předem, na recepci už nic vypisovat nebudete.', btn: 'Dokončit registraci',
}, { card: t.pale, icons: { note: 'shield-check' } });
export const contact = (t: Tone, title: string, text: string): SectionDef => part(t, 'contact', 'Potřebujete poradit?', {
  kicker: 'Naše recepce', title, text, callLabel: 'Zavolat na recepci', phone: '{{klinika.telefon}}', writeLabel: 'Napsat e-mail', mail: '{{klinika.email}}',
  person: 'Vaše recepce', role: '{{klinika.nazev}}', bubble: 'Dobrý den, potřebujete poradit s přípravou nebo s termínem? Stačí zavolat nebo napsat.',
}, { bg: t.pale, card: PAPER, band: t.panel, layout: 1, portrait: true, icons: { phone: 'phone-call', mail: 'envelope-simple', arrow: 'arrow-up-right' } });
export const footer = (t: Tone, layout: number, title: string, legal = 'Tento e-mail se týká Vaší rezervace u nás.'): SectionDef => part(t, 'footer', 'Kudy k nám – mapa a patička', {
  title, address: '{{klinika.adresa}}',
  way: '{{klinika.vchod}}',
  hoursTitle: 'Ordinační hodiny', parking: '{{klinika.parkovani}}', nav: 'Navigovat', company: '{{klinika.nazev}}', legal,
}, { card: PAPER, band: t.panel, layout, icons: { address: 'map-pin', hours: 'clock', parking: 'car' } });

export const HELP = 'Potřebujete poradit?';
export const HELP_TEXT = 'Rádi Vám s přípravou i výběrem termínu pomůžeme.';
