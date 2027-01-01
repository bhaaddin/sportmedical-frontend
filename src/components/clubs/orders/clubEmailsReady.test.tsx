/* A club must get the designed e-mails from the first one on: who makes them, when, and what is left alone. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clubEmailsReady, resetClubEmailsForTests } from './clubEmailsReady';

const { get, post, put, settings } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), settings: vi.fn() }));
vi.mock('../../../api/client', () => {
  const client = { get, post, put, delete: vi.fn() };
  return { default: client, client };
});
vi.mock('../../../api/clinicSettings', async (orig) => ({ ...(await orig<typeof import('../../../api/clinicSettings')>()), readSettings: settings }));
vi.mock('../../../pages/settings/validity/designer/realMap', async (orig) => ({ ...(await orig<typeof import('../../../pages/settings/validity/designer/realMap')>()), ensureMap: () => Promise.resolve({ state: 'noAddress' }) }));
vi.mock('../../../pages/settings/validity/designer/browserImages', () => ({
  createBrowserImages: () => ({ icon: () => 'data:image/png;base64,AAAA', monogram: () => 'data:image/png;base64,AAAA', map: () => 'data:image/jpeg;base64,BBBB', settled: () => Promise.resolve() }),
}));

const CLUB = ['club-order-invitation', 'club-block-booked', 'club-block-moved', 'club-block-cancelled'];
const FILLED = {
  'pub.siteName': 'ZZ klinika', 'pub.contactEmail': 'zz@example.invalid', 'pub.contactPhone': '+420 000 000 000', 'pub.contactAddress': 'ZZ ulice 1, Praha', 'pub.openingHours': 'Po–Pá 8:00–16:00',
  'pub.contactCity': 'Praha', 'pub.parkingInfo': 'Před domem', 'pub.entranceInfo': 'Zvonek 1',
};
let saved: Record<string, string>;
let json: Record<string, string>;
const designs = () => ({ arrivalMinutes: 10, items: ['booking-confirmation', ...CLUB].map((code) => ({ code, subject: null, html: saved[code] ?? null, designJson: json[code] ?? null, autoSend: true })) });
const sent = () => (put.mock.calls as Array<[string, { items: Array<{ code: string; html: string }> }]>).map(([, body]) => body.items);

beforeEach(() => {
  resetClubEmailsForTests();
  [get, post, put, settings].forEach((m) => m.mockReset());
  saved = {};
  json = {};
  localStorage.setItem('permissions', JSON.stringify(['communication.manage']));
  get.mockImplementation(() => Promise.resolve({ data: designs() }));
  put.mockImplementation((_url: string, body: { items: Array<{ code: string; html: string; designJson: string }> }) => {
    body.items.forEach((i) => { saved[i.code] = i.html; json[i.code] = i.designJson; });
    return Promise.resolve({ data: designs() });
  });
  post.mockResolvedValue({ data: { url: 'https://api.invalid/a.png' } });
  settings.mockResolvedValue(FILLED);
});

describe('designed e-mails to a club without opening the settings', () => {
  it('saves the four to a club, leaves the patient ones, and asks only once', async () => {
    await Promise.all([clubEmailsReady(true), clubEmailsReady()]);
    await clubEmailsReady();
    expect(sent().map((items) => items.map((i) => i.code))).toEqual([CLUB]);
    expect(sent()[0]![0]!.html).toContain('{{klub.nazev}}');
  });

  it('never touches an e-mail the clinic has saved, not even one saved while the rest was drawn', async () => {
    saved['club-block-moved'] = '<html>vlastní</html>';
    settings.mockImplementation(() => { saved['club-block-booked'] = '<html>mezitím</html>'; return Promise.resolve(FILLED); });
    await clubEmailsReady();
    expect(sent().map((items) => items.map((i) => i.code))).toEqual([['club-order-invitation', 'club-block-cancelled']]);
  });

  it('a design saved before the club agreed to its terms gets the button and today\'s words, and keeps what the clinic wrote', async () => {
    await clubEmailsReady();
    const old = JSON.parse(json['club-block-booked']!) as { designs: Record<string, { sections: Record<string, { fields: Record<string, string> }> }> };
    for (const look of Object.values(old.designs)) { delete look.sections.agree; look.sections.players!.fields.title = 'ZZ vlastní nadpis'; }
    json['club-block-booked'] = JSON.stringify(old);
    json['club-order-invitation'] = json['club-order-invitation']!.replaceAll('vyplňte prosím činnosti a počty hráčů', 'vyberte prosím termíny');
    resetClubEmailsForTests();
    put.mockClear();
    await clubEmailsReady();
    expect(sent().map((items) => items.map((i) => i.code))).toEqual([['club-order-invitation', 'club-block-booked']]);
    expect(saved['club-block-booked']).toContain('Odsouhlasit termíny');
    expect(saved['club-block-booked']).toContain('ZZ vlastní nadpis');
    expect(json['club-order-invitation']).not.toContain('vyberte prosím termíny');
    resetClubEmailsForTests();
    put.mockClear();
    await clubEmailsReady();
    expect(put).not.toHaveBeenCalled();
  });

  it('in the background waits for the clinic details; before sending by hand it does not', async () => {
    settings.mockResolvedValue({ 'pub.siteName': 'ZZ klinika' });
    await clubEmailsReady(true);
    expect(put).not.toHaveBeenCalled();
    await clubEmailsReady();
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('points the pictures to the public address of the clinic, not to where the app runs', async () => {
    settings.mockResolvedValue({ ...FILLED, 'pub.siteUrl': 'https://ordinace.example' });
    await clubEmailsReady();
    expect(sent()[0]![0]!.html).toContain('https://ordinace.example/email/klub-objednavka.jpg');
    expect(sent()[0]![0]!.html).not.toContain(window.location.origin);
  });

  it('asks nothing without the permission, and a failure is tried again later', async () => {
    localStorage.setItem('permissions', '[]');
    await clubEmailsReady();
    expect(get).not.toHaveBeenCalled();
    localStorage.setItem('permissions', JSON.stringify(['communication.manage']));
    get.mockRejectedValueOnce(new Error('x'));
    await clubEmailsReady();
    expect(put).not.toHaveBeenCalled();
    await clubEmailsReady();
    expect(put).toHaveBeenCalledTimes(1);
  });
});
