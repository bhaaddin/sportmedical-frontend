/* Synthetic "ZZ test" data and a url-based client mock for the Platnost prohlídek tests. Nothing here is a real person. */
import { vi } from 'vitest';
import { AxiosError } from 'axios';

export const notFound = () => new AxiosError('x', 'ERR', undefined, undefined, { status: 404, data: {} } as never);

export const OVERVIEW = {
  total: 12, waiting: 5, sent: 3, booked: 2, bookedElsewhere: 1, examined: 1, unsubscribed: 1, noEmail: 0,
  dueNext30Days: 4, sentLast30Days: 7, enabled: false, lastImportAtUtc: '2026-12-20T09:30:00Z',
};

export const ROW = {
  id: 'c1', fullName: 'ZZ test Klient', email: 'zz.test@example.invalid', phone: null, birthDate: null, examType: 'Sportovní',
  lastExamDate: '2025-12-24', dueDate: '2026-12-24', status: 'active', lastSentAtUtc: null,
  nextStep: { offsetDays: -7, date: '2026-12-17' }, homeOffice: null,
  verifyUntil: null, elsewhereDate: null, resumeOn: null,
};
export const ROW2 = { ...ROW, id: 'c2', fullName: 'ZZ test Druhý', email: 'zz.druhy@example.invalid', status: 'unsubscribed' };

export const DETAIL = {
  ...ROW,
  history: [
    { atUtc: '2026-12-01T08:00:00Z', kind: 'imported', text: 'Import z Excelu', actor: null },
    { atUtc: '2026-12-10T08:00:00Z', kind: 'sent', text: '30 dní před koncem platnosti', actor: null },
  ],
};

export const PLAN = { days: [{ date: '2026-12-28', count: 3 }, { date: '2026-12-29', count: 0 }, { date: '2027-01-02', count: 1 }], byStep: [{ offsetDays: -30, count: 1 }, { offsetDays: -7, count: 3 }] };

export const LOOK = {
  brandColor: '#445566', backgroundColor: '#F3F6F8', textColor: '#001E2C', buttonColor: '#445566', buttonTextColor: '#FFFFFF',
  logoUrl: null, headerTitle: 'ZZ test klinika', footerText: 'ZZ test patička', bookButtonText: 'Objednat se na prohlídku', showAnswerLinks: true,
};
export const SETTINGS = {
  enabled: false, testEmail: null, defaultValidityMonths: 12, examTypes: [{ name: 'Sportovní', validityMonths: 24 }], bookingUrl: null,
  sendFromHour: 9, sendToHour: 18, dailyLimit: 100, look: LOOK,
};
export const STEPS = {
  items: [
    { id: 's1', offsetDays: -30, enabled: true, subject: 'Blíží se výročí', bodyHtml: '<p>{{klient.osloveni}}, blíží se výročí.</p>' },
    { id: 's2', offsetDays: 14, enabled: true, subject: 'Výročí uplynulo', bodyHtml: '<p>Výročí uplynulo.</p>' },
  ],
  placeholders: [
    { key: 'klient.osloveni', label: 'Oslovení', sample: 'Dobrý den' },
    { key: 'klient.jmeno', label: 'Jméno', sample: 'ZZ' },
  ],
};

export const TEMPLATES = {
  items: [
    { kind: 'before', subject: 'Končí {{prohlidka.kdy}}', bodyHtml: '<p>{{klient.osloveni}}, platnost končí {{prohlidka.kdy}}.</p>' },
    { kind: 'on', subject: 'Dnes končí', bodyHtml: '<p>Dnes končí.</p>' },
    { kind: 'after', subject: 'Skončila', bodyHtml: '<p>Platnost skončila.</p>' },
  ],
  placeholders: [
    { key: 'klient.osloveni', label: 'Oslovení', sample: 'Dobrý den' },
    { key: 'klient.jmeno', label: 'Jméno', sample: 'ZZ' },
  ],
};

export const IMPORT_TRIAL = {
  dryRun: true, rows: 10, created: 6, updated: 2, unchanged: 1, duplicatesInFile: 1, skippedNoEmail: 0, skippedUnsubscribed: 0,
  errors: [{ row: 7, reason: 'Chybí datum prohlídky' }], batchId: null,
};

export type Routes = Record<string, unknown | (() => unknown)>;

/** A mock client that answers by url; a route set to 'missing' is a 404, an Error is thrown. */
export function mockClient() {
  const get = vi.fn();
  const post = vi.fn();
  const put = vi.fn();
  const answer = (table: Routes) => (url: string) => {
    const hit = table[url];
    if (hit === undefined || hit === 'missing') return Promise.reject(notFound());
    if (hit instanceof Error) return Promise.reject(hit);
    return Promise.resolve({ data: typeof hit === 'function' ? (hit as () => unknown)() : hit });
  };
  return {
    get, post, put,
    client: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a), put: (...a: unknown[]) => put(...a), delete: vi.fn() },
    serve(table: { get?: Routes; post?: Routes; put?: Routes }) {
      get.mockImplementation((url: string) => answer(table.get ?? {})(url));
      post.mockImplementation((url: string) => answer(table.post ?? {})(url));
      put.mockImplementation((url: string) => answer(table.put ?? {})(url));
    },
  };
}

/** One shared instance: `vi.mock('.../client', ...)` hands its client to the module under test, the test drives `mock`. */
export const mock = mockClient();
export const mockedClientModule = () => ({ default: mock.client, client: mock.client });
