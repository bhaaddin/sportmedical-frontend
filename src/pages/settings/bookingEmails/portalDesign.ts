/*
 * The three e-mails about the patient portal: the access the desk sends, the answer to "Zapomenuté heslo" and the note to the
 * old address when the e-mail has changed. They wear the colours of the portal itself, so the patient knows where the link leads.
 */
import type { SectionDef } from '../validity/designer/designModel';
import { HELP, PAPER, button, contact, footer, opening, part } from './bookingParts';
import type { Tone } from './bookingParts';
import type { PortalKind } from './bookingKinds';

const INK: Tone = { deep: '#0e1013', onDeep: PAPER, panel: '#0e1013', tone: '#a8560d', mid: '#d97f1c', pale: '#fdf4e9', hi: '#f0912e', ink: '#15161a', muted: '#5c6067' };
export const PORTAL_TONES: Record<PortalKind, Tone> = { portalAccess: INK, portalPassword: INK, portalEmail: INK };

export const PORTAL_PLACEHOLDERS: ReadonlyArray<readonly [string, string]> = [
  ['klient.osloveni', 'Oslovení'], ['klient.cele_jmeno', 'Celé jméno'], ['klient.jmeno', 'Jméno klienta'],
  ['odkaz.platnost', 'Jak dlouho odkaz platí'], ['odkaz.heslo', 'Adresa pro nastavení hesla'], ['odkaz.portal', 'Adresa přihlášení'],
  ['klinika.nazev', 'Název ordinace'], ['klinika.telefon', 'Telefon ordinace'], ['klinika.email', 'E-mail ordinace'],
  ['klinika.mesto', 'Město / čtvrť'], ['klinika.adresa', 'Adresa'], ['klinika.hodiny', 'Otevírací hodiny'], ['klinika.parkovani', 'Parkování / MHD'], ['klinika.vchod', 'Kudy ke vchodu'],
];

export const PORTAL_LABEL: Record<string, string> = {
  'term.who': 'Popisek jména', 'term.valid': 'Popisek platnosti odkazu', 'term.once': 'Řádek pod platností',
};

export const PORTAL_PICTURE: Record<PortalKind, string> = {
  portalAccess: '/email/portal-pristup.jpg', portalPassword: '/email/portal-heslo.jpg', portalEmail: '/email/portal-email.jpg',
};
export const PORTAL_PICTURES: ReadonlyArray<readonly [string, string]> = [
  [PORTAL_PICTURE.portalAccess, 'Přehled'], [PORTAL_PICTURE.portalPassword, 'Zámek'], [PORTAL_PICTURE.portalEmail, 'Obálka'],
];

const portalOpening = (t: Tone, icon: string, title: string): SectionDef => opening(t, icon, { badge: 'Pacientský portál', title, date: '' });
const card = (t: Tone, link: boolean): SectionDef => part(t, 'term', link ? 'Karta se jménem a platností odkazu' : 'Karta se jménem', {
  who: 'Přístup pro', ...(link ? { valid: 'Odkaz platí', once: 'Použít ho lze jen jednou.' } : {}),
}, { card: PAPER, icons: { person: 'user', time: 'clock' } });
const hello = (t: Tone, text: string, label: string): SectionDef => part(t, 'intro', label, { title: '{{klient.osloveni}},', text });
const note = (t: Tone, title: string, text: string): SectionDef => part(t, 'note', 'Bezpečnost', { title, text }, { card: t.pale, icons: { note: 'shield-check' } });
const foot = (t: Tone): SectionDef => footer(t, 5, 'Kde nás najdete', 'Tento e-mail se týká Vašeho přístupu do pacientského portálu.');

export const PORTAL_PARTS: Record<PortalKind, (t: Tone) => SectionDef[]> = {
  portalAccess: (t) => [
    portalOpening(t, 'user', 'Váš portál<br>je připravený.'),
    card(t, true),
    hello(t, 'připravili jsme Vám přístup do pacientského portálu. Stačí si nastavit heslo a příště se už přihlásíte jen e-mailem a heslem.', 'Oslovení, text a tlačítko'),
    button(t, 'Nastavit heslo a otevřít portál'),
    part(t, 'bring', 'Co v portálu najdete', {
      title: 'Co v portálu najdete', b1: 'Své termíny, které přesunete i zrušíte sami', b2: 'Výsledky měření a lékařské zprávy', b3: 'Do kdy platí Vaše prohlídka', b4: 'Dotazník, který vyplníte v klidu doma', b5: '',
    }, { card: t.pale, icons: { item: 'check' } }),
    note(t, 'Odkaz je jen pro Vás', 'Nepřeposílejte ho prosím nikomu dalšímu. Vede k Vašim zdravotním údajům.'),
    contact(t, HELP, 'S přihlášením Vám rádi pomůžeme.'),
    foot(t),
  ],
  portalPassword: (t) => [
    portalOpening(t, 'shield-check', 'Nastavte si<br>nové heslo.'),
    card(t, true),
    hello(t, 'požádali jste o nové heslo do pacientského portálu. Nastavíte si ho jedním klepnutím.', 'Oslovení, text a tlačítko'),
    button(t, 'Nastavit nové heslo'),
    note(t, 'Nežádali jste o něj?', 'Pak nemusíte nic dělat. Vaše současné heslo platí dál.'),
    contact(t, HELP, 'S přihlášením Vám rádi pomůžeme.'),
    foot(t),
  ],
  portalEmail: (t) => [
    portalOpening(t, 'envelope-simple', 'Váš e-mail<br>se změnil.'),
    card(t, false),
    hello(t, 'v pacientském portálu byl změněn Váš e-mail. Tato adresa už k přihlášení neslouží, zprávy od nás budou chodit na novou.', 'Oslovení a text'),
    note(t, 'Neměnili jste ho Vy?', 'Zavolejte nám prosím co nejdříve na {{klinika.telefon}}. Přístup hned zablokujeme.'),
    contact(t, HELP, 'Se vším kolem přihlášení Vám rádi pomůžeme.'),
    foot(t),
  ],
};

export const PORTAL_SUBJECT: Record<PortalKind, string> = {
  portalAccess: 'Váš přístup do pacientského portálu', portalPassword: 'Nové heslo do pacientského portálu', portalEmail: 'Změna e-mailu v pacientském portálu',
};
export const PORTAL_PREHEADER: Record<PortalKind, string> = {
  portalAccess: 'Nastavte si heslo a máte termíny i výsledky na jednom místě.',
  portalPassword: 'Odkaz platí {{odkaz.platnost}}. Pokud jste o něj nežádali, nemusíte nic dělat.',
  portalEmail: 'Pokud jste ho neměnili Vy, dejte nám prosím vědět.',
};

const ONE: ReadonlyArray<readonly [number, string]> = [[0, 'Ukázka']];
export const PORTAL_CASES: Record<PortalKind, ReadonlyArray<readonly [number, string]>> = { portalAccess: ONE, portalPassword: ONE, portalEmail: ONE };

/** The preview's patient; the lifetimes are those of the server (PortalOneTimeLink). */
export const portalSample = (kind: PortalKind, woman: boolean): Record<string, string> => ({
  'klient.osloveni': woman ? 'Dobrý den, paní Nováková' : 'Dobrý den, pane Nováku', 'klient.cele_jmeno': woman ? 'Jana Nováková' : 'Jan Novák', 'klient.jmeno': woman ? 'Jana' : 'Jan',
  'odkaz.heslo': kind === 'portalEmail' ? '' : '#', 'odkaz.platnost': kind === 'portalAccess' ? '7 dní' : kind === 'portalPassword' ? '60 minut' : '', 'odkaz.portal': '#',
});
