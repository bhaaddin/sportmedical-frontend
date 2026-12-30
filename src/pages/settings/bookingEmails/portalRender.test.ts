/* The three e-mails about the portal: whose access it is, the one-time link, and nothing the server does not know. */
import { describe, expect, it } from 'vitest';
import { clinicInfoOf } from '../validity/designer/clinicInfo';
import { motifOf, serializeKind } from '../validity/designer/designModel';
import { buildAllBooking } from './bookingBuild';
import { bookingDocOf, bookingSample, freshBooking, parseBooking } from './bookingDesign';
import type { BookingDesign } from './bookingDesign';
import { BOOKING_CODE, PORTAL_KINDS, bookingEmailLink } from './bookingKinds';
import type { BookingKind } from './bookingKinds';
import { renderBooking } from './bookingRender';

const PNG = 'data:image/png;base64,AAAA';
const images = { icon: () => PNG, monogram: () => PNG, map: () => PNG, settled: () => Promise.resolve() };
const clinic = clinicInfoOf({ name: 'ZZ klinika', phone: '+420 000 000 000', email: 'zz@example.invalid', address: 'ZZ ulice 1, Praha', bookingEnabled: true, openingHours: 'Po–Pá 8:00–16:00' }, { city: 'Praha', parking: 'Parkoviště' });
const draw = (kind: BookingKind, mode: 'template' | 'preview', design: BookingDesign = freshBooking(kind)) =>
  renderBooking({ kind, design, mode, data: mode === 'preview' ? bookingSample(kind, 'F', 0, 10, clinic) : {}, clinic, origin: 'https://app.test', images }).html;

/* The details PortalEmailDocument.cs fills in. */
const KNOWN = new Set([
  'klient.osloveni', 'klient.cele_jmeno', 'klient.jmeno', 'odkaz.heslo', 'odkaz.platnost', 'odkaz.portal',
  'klinika.nazev', 'klinika.telefon', 'klinika.email', 'klinika.adresa', 'klinika.mesto', 'klinika.parkovani', 'klinika.hodiny', 'klinika.vchod',
]);

describe.each(PORTAL_KINDS)('portal e-mail "%s"', (kind) => {
  it('asks the server only for details it knows', () => {
    const html = draw(kind, 'template');
    const used = [...html.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g), ...html.matchAll(/<!--if:([\w.]+)-->/g)].map((m) => m[1]!);
    expect(used.filter((key) => !KNOWN.has(key))).toEqual([]);
    expect(html).toContain('https://app.test/email/portal-');
  });

  it('keeps the name and the link even when every part it may hide is hidden', () => {
    const hidden = freshBooking(kind);
    for (const section of Object.values(motifOf(hidden).sections)) section.show = false;
    const html = draw(kind, 'template', parseBooking(kind, serializeKind(hidden)));
    expect(html).toContain('{{klient.cele_jmeno}}');
    expect(html.includes('href="{{odkaz.heslo}}"')).toBe(kind !== 'portalEmail');
  });

  it('opens on its own settings page', () => {
    expect(bookingEmailLink(kind)).toBe(`/nastaveni/emaily-portal?email=${BOOKING_CODE[kind]}`);
  });
});

it('says how long the link works, and the note about a changed e-mail has no link', () => {
  expect(draw('portalAccess', 'preview')).toMatch(/Jana Nováková[\s\S]*7 dní[\s\S]*jen jednou/);
  expect(draw('portalPassword', 'preview')).toContain('60 minut');
  expect(draw('portalEmail', 'preview')).not.toMatch(/Odkaz platí|Nastavit/);
});

it('builds all three with uploaded pictures', async () => {
  const built = await buildAllBooking(bookingDocOf([], PORTAL_KINDS), { clinic, origin: 'https://app.test', images, upload: () => Promise.resolve('https://api.invalid/a.png') });
  expect(built.map((b) => b.code)).toEqual(['portal-access', 'portal-password', 'portal-email-changed']);
  for (const one of built) {
    expect(one.html + one.designJson).not.toContain('data:image');
    expect(one.html.length).toBeLessThan(900 * 1024);
  }
});
