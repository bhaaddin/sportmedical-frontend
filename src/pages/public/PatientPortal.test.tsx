/*
 * The patient portal's documents. What the patient sees is exactly what the
 * clinic released - the list comes from the server already filtered - so what
 * is worth pinning here is the page's half: each released document opens from
 * its own link, bound to this token, and an empty list says why it is empty.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { PortalAppointment, PortalDashboard, PortalMe } from '../../api/patientPortal';
import { VIEWPORTS, setViewport } from '../../test/viewport';

const openPortal = vi.fn();
const cancelPortalAppointment = vi.fn();
const portalFreeTimes = vi.fn();
const movePortalAppointment = vi.fn();
const loadPortalQuestionnaire = vi.fn();
const openPortalRegistration = vi.fn();
const changePortalContacts = vi.fn();
const signOutHere = vi.fn();

vi.mock('../../api/patientPortal', async () => {
  const actual = await vi.importActual<typeof import('../../api/patientPortal')>('../../api/patientPortal');
  return {
    ...actual, openPortal, cancelPortalAppointment, portalFreeTimes, movePortalAppointment, loadPortalQuestionnaire, openPortalRegistration, changePortalContacts, signOutHere,
  };
});

// The help card reads the clinic's public contacts; a quiet clinic here keeps
// these tests about the portal itself.
vi.mock('../../api/clinicSettings', async () => {
  const actual = await vi.importActual<typeof import('../../api/clinicSettings')>('../../api/clinicSettings');
  return {
    ...actual,
    readPublicClinic: vi.fn().mockResolvedValue({
      name: 'Ordinace',
      email: '',
      phone: '',
      address: '',
      bookingEnabled: true,
    }),
  };
});

const { default: PatientPortal } = await import('./PatientPortal');
const { PortalRequestError } = await import('../../api/patientPortal');

const dashboard = (over: Partial<PortalDashboard> = {}): PortalDashboard => ({
  givenName: 'Jan',
  familyName: 'Novák',
  appointments: [],
  pastAppointments: [],
  documents: [],
  invoices: [],
  ...over,
});

const renderPortal = (token = 'tok-123', tab = '') =>
  render(
    <MemoryRouter initialEntries={[`/portal/${token}${tab === '' ? '' : `?zalozka=${tab}`}`]}>
      <Routes>
        <Route path="/portal/:token" element={<PatientPortal />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  setViewport(VIEWPORTS.desktop);
  openPortal.mockReset();
  [cancelPortalAppointment, portalFreeTimes, movePortalAppointment, loadPortalQuestionnaire, openPortalRegistration, changePortalContacts, signOutHere].forEach((m) => m.mockReset());
});

const inAWeek = new Date(Date.now() + 7 * 24 * 3600 * 1000);
const upcoming = (over: Partial<PortalAppointment> = {}): PortalAppointment => ({
  id: 'appt-1',
  activityName: 'Sportovní prohlídka',
  startUtc: inAWeek.toISOString(),
  endUtc: new Date(inAWeek.getTime() + 30 * 60 * 1000).toISOString(),
  status: 'Scheduled',
  cancelUntilUtc: new Date(inAWeek.getTime() - 24 * 3600 * 1000).toISOString(),
  ...over,
});

describe('cancelling an appointment from the patient portal', () => {
  it('offers a cancel only while the server says the deadline is still ahead', async () => {
    openPortal.mockResolvedValue(
      dashboard({
        appointments: [upcoming(), upcoming({ id: 'appt-2', cancelUntilUtc: null })],
      }),
    );
    renderPortal(undefined, 'terminy');

    expect(await screen.findAllByText('Sportovní prohlídka')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Zrušit termín' })).toHaveLength(1);
  });

  it('cancels through the token, then re-reads the dashboard from the server', async () => {
    openPortal
      .mockResolvedValueOnce(dashboard({ appointments: [upcoming()] }))
      .mockResolvedValueOnce(dashboard());
    cancelPortalAppointment.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPortal('tok-abc');

    await userEvent.click(await screen.findByRole('button', { name: 'Zrušit termín' }));

    await waitFor(() => expect(cancelPortalAppointment).toHaveBeenCalledWith('tok-abc', 'appt-1', null));
    expect(await screen.findByText('Termín byl zrušen.')).toBeInTheDocument();
    expect(openPortal).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Zrušit termín' })).not.toBeInTheDocument();
  });

  it("shows the server's own reason when it refuses", async () => {
    const { PortalCancelError } = await import('../../api/patientPortal');
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming()] }));
    cancelPortalAppointment.mockRejectedValue(new PortalCancelError('Termín už je příliš blízko.', 409));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPortal();

    await userEvent.click(await screen.findByRole('button', { name: 'Zrušit termín' }));

    expect(await screen.findByText('Termín už je příliš blízko.')).toBeInTheDocument();
    expect(openPortal).toHaveBeenCalledTimes(1);
  });
});

describe('documents in the patient portal', () => {
  it('says why the list is empty when nothing has been released', async () => {
    openPortal.mockResolvedValue(dashboard());
    renderPortal(undefined, 'dokumenty');
    expect(await screen.findByText(/Jakmile vám je ordinace uvolní/)).toBeInTheDocument();
  });

  it('opens each released document from its own link, bound to this token', async () => {
    openPortal.mockResolvedValue(
      dashboard({
        documents: [
          { id: 'doc-1', title: 'Výpis ze zdravotní dokumentace (20. 5. 2026)', issuedAtUtc: '2026-09-30T10:00:00Z' },
        ],
      }),
    );
    renderPortal('tok-abc', 'dokumenty');

    expect(await screen.findByText('Výpis ze zdravotní dokumentace (20. 5. 2026)')).toBeInTheDocument();

    const link = screen.getByRole('link', { name: /Otevřít dokument Výpis/ });
    expect(link.getAttribute('href')).toMatch(
      /\/api\/patient-portal\/tok-abc\/documents\/doc-1$/,
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
});

/* ── Výsledky (artboard V-Vysledky) ── */

const session = (over: Partial<NonNullable<PortalDashboard['results']>[number]> = {}) => ({
  id: 'ses-1',
  sessionDate: '2026-09-24T07:30:00Z',
  practitionerName: 'MUDr. Nováková',
  restingHeartRateBpm: 0,
  maxHeartRateBpm: 191,
  vo2MaxMlMinKg: 54.2,
  anaerobicThresholdBpm: 168,
  systolicBloodPressure: 0,
  diastolicBloodPressure: 0,
  bodyFatPercentage: 0,
  muscleMassKg: 0,
  ...over,
});

/* Every column of contract C-M filled in. */
const FULL = {
  measuredOn: '2026-09-20',
  thresholdPercentVo2Max: 82,
  maxPowerWatts: 348,
  weightKg: 79.1,
  powerPerKg: 4.4,
  device: 'Cortex MetaMax',
  protocolType: 'Bicyklový ergometr',
  trainingZones: [
    { name: 'Regenerace', toBpm: 124 },
    { name: 'Vytrvalost', fromBpm: 125, toBpm: 148, note: 'dlouhé výjezdy' },
  ],
};

const tile = (label: string): HTMLElement => {
  const latest = screen.getByRole('region', { name: 'Poslední měření' });
  const element = within(latest).getByText(label).parentElement;
  if (element === null) throw new Error(`no tile for ${label}`);
  return element;
};

const openResults = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Výsledky' }));
  return screen.findByTestId('results-view');
};

describe('the results tab', () => {
  beforeEach(() => {
    setViewport(VIEWPORTS.desktop);
  });

  it('shows what the session stores and "—" for everything it does not', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [session()] }));
    renderPortal();
    await openResults();

    expect(screen.getByRole('heading', { level: 1, name: 'Moje výsledky' })).toBeInTheDocument();
    expect(screen.getByText('1 měření')).toBeInTheDocument();
    expect(within(tile('VO₂max')).getByText('54,2')).toBeInTheDocument();
    expect(within(tile('Maximální tep')).getByText('191')).toBeInTheDocument();
    expect(within(tile('Tep na prahu')).getByText('168')).toBeInTheDocument();
    // What the session does not carry is a dash, never a guess.
    for (const label of [
      'Klidový tep', 'Tělesný tuk', 'Svalová hmota', 'Krevní tlak', 'Hmotnost',
      'Práh v % VO₂max', 'Maximální výkon', 'Výkon na kg',
    ]) {
      expect(within(tile(label)).getByText('—')).toBeInTheDocument();
    }
  });

  it('draws a blood pressure when both numbers are there', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [session({ systolicBloodPressure: 120, diastolicBloodPressure: 80, bodyFatPercentage: 12.4 })] }));
    renderPortal();
    await openResults();

    expect(within(tile('Krevní tlak')).getByText('120/80')).toBeInTheDocument();
    expect(within(tile('Tělesný tuk')).getByText('12,4')).toBeInTheDocument();
  });

  it('reads every measured value from the columns of the result', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [session(FULL)] }));
    renderPortal();
    await openResults();

    expect(within(tile('Hmotnost')).getByText('79,1')).toBeInTheDocument();
    expect(within(tile('Práh v % VO₂max')).getByText('82')).toBeInTheDocument();
    expect(within(tile('Maximální výkon')).getByText('348')).toBeInTheDocument();
    expect(within(tile('Výkon na kg')).getByText('4,4')).toBeInTheDocument();
    expect(screen.getByText(/20\. 9\. 2026 · MUDr\. Nováková/)).toBeInTheDocument();
    const zones = screen.getByRole('list', { name: 'Tréninkové zóny' });
    expect(within(zones).getByText('Regenerace')).toBeInTheDocument();
    expect(within(zones).getByText('do 124 bpm')).toBeInTheDocument();
    expect(within(zones).getByText('125–148 bpm')).toBeInTheDocument();
    expect(within(zones).getByText('dlouhé výjezdy')).toBeInTheDocument();
    const facts = screen.getByText('Údaje o měření').parentElement as HTMLElement;
    expect(within(facts).getByText('Bicyklový ergometr')).toBeInTheDocument();
    expect(within(facts).getByText('Cortex MetaMax')).toBeInTheDocument();
  });

  it('never shows the notes of the doctor, even if an older API still sends them', async () => {
    openPortal.mockResolvedValue(dashboard({
      results: [session({ ...FULL, ...({ rawPractitionerNotes: 'Soukromá poznámka lékaře.\n\n[Ruční zápis]\nPřístroj: Starý\nMax. výkon: 999 W' } as object) })],
    }));
    renderPortal();
    await openResults();

    expect(screen.queryByText(/Soukromá poznámka/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ruční zápis/)).not.toBeInTheDocument();
    expect(screen.queryByText(/999/)).not.toBeInTheDocument();
    expect(screen.queryByText('Starý')).not.toBeInTheDocument();
  });

  it('draws "—" for the facts of the measurement it does not have', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [session()] }));
    renderPortal();
    await openResults();

    const facts = screen.getByText('Údaje o měření').parentElement as HTMLElement;
    expect(within(facts).getAllByText('—')).toHaveLength(2);
    expect(screen.queryByRole('list', { name: 'Tréninkové zóny' })).not.toBeInTheDocument();
  });

  it('says there are no measurements instead of drawing empty tiles or a chart', async () => {
    openPortal.mockResolvedValue(dashboard());
    renderPortal();
    await openResults();

    expect(screen.getAllByText('Zatím tu nejsou žádná měření.').length).toBeGreaterThan(0);
    expect(screen.queryByText('VO₂max')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('lists every measurement, newest first', async () => {
    openPortal.mockResolvedValue(dashboard({
      results: [
        session({ id: 'a', sessionDate: '2026-03-16T10:00:00Z', vo2MaxMlMinKg: 52.6 }),
        session({ id: 'b', sessionDate: '2026-09-24T10:00:00Z', vo2MaxMlMinKg: 54.2 }),
      ],
    }));
    renderPortal();
    await openResults();

    const table = screen.getByRole('table', { name: 'Všechna měření' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText('24. 9. 2026')).toBeInTheDocument();
    expect(within(rows[2]).getByText('16. 3. 2026')).toBeInTheDocument();
  });

  it('the overview teases the latest measurement only when there is one', async () => {
    openPortal.mockResolvedValue(dashboard());
    const { unmount } = renderPortal();
    await screen.findByText('Nemáte žádný nadcházející termín');
    expect(screen.queryByText('Jak se vyvíjíte')).not.toBeInTheDocument();
    unmount();

    openPortal.mockResolvedValue(dashboard({ results: [session()] }));
    renderPortal();
    expect(await screen.findByText('Jak se vyvíjíte')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Všechna měření' }));
    expect(await screen.findByTestId('results-view')).toBeInTheDocument();
  });

  it('says nothing about importing from a device on screen', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [session()] }));
    renderPortal();
    await openResults();
    expect(screen.queryByText(/import|Vald|zařízení/i)).not.toBeInTheDocument();
  });
});

describe('three layouts', () => {
  const withResults = () => openPortal.mockResolvedValue(
    dashboard({ appointments: [upcoming()], results: [session()] }),
  );

  it('phone: one column, "Objednat termín" pinned at the bottom, measurements as cards', async () => {
    setViewport(VIEWPORTS.phone);
    withResults();
    renderPortal();

    expect(await screen.findByText('Sportovní prohlídka')).toBeInTheDocument();
    const bar = document.querySelector('[data-pinned="true"]') as HTMLElement | null;
    expect(bar).not.toBeNull();
    expect(within(bar as HTMLElement).getByRole('link', { name: 'Objednat termín' })).toBeInTheDocument();

    await openResults();
    expect(screen.getByRole('list', { name: 'Všechna měření' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it.each([['iPad', VIEWPORTS.tablet], ['desktop', VIEWPORTS.desktop]])('%s: nothing is pinned and measurements are a table', async (_n, width) => {
    setViewport(width);
    withResults();
    renderPortal();

    expect(await screen.findByText('Sportovní prohlídka')).toBeInTheDocument();
    expect(document.querySelector('[data-pinned="true"]')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Portál' })).toBeInTheDocument();

    await openResults();
    expect(screen.getByRole('table', { name: 'Všechna měření' })).toBeInTheDocument();
  });
});

describe.each([
  ['phone', VIEWPORTS.phone],
  ['iPad', VIEWPORTS.tablet],
  ['desktop', VIEWPORTS.desktop],
])('results with all, some and no values on a %s', (name, width) => {
  beforeEach(() => setViewport(width));

  const listing = () => (name === 'phone'
    ? screen.getByRole('list', { name: 'Všechna měření' })
    : screen.getByRole('table', { name: 'Všechna měření' }));

  it('all values: the tiles and the list of every measurement carry the columns', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [session(FULL)] }));
    renderPortal();
    await openResults();

    expect(within(tile('Maximální výkon')).getByText('348')).toBeInTheDocument();
    expect(within(tile('Výkon na kg')).getByText('4,4')).toBeInTheDocument();
    const all = within(listing());
    expect(all.getByText('348 W')).toBeInTheDocument();
    expect(all.getByText('79,1 kg')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tréninkové zóny' })).toBeInTheDocument();
  });

  it('some values: what is missing is a dash, what is there is shown', async () => {
    openPortal.mockResolvedValue(dashboard({
      results: [session({ maxPowerWatts: 300, weightKg: null, powerPerKg: null, thresholdPercentVo2Max: null, device: null, trainingZones: null })],
    }));
    renderPortal();
    await openResults();

    expect(within(tile('Maximální výkon')).getByText('300')).toBeInTheDocument();
    for (const label of ['Hmotnost', 'Výkon na kg', 'Práh v % VO₂max']) {
      expect(within(tile(label)).getByText('—'), label).toBeInTheDocument();
    }
    const all = within(listing());
    expect(all.getByText('300 W')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Tréninkové zóny' })).not.toBeInTheDocument();
  });

  it('no values: the page says there are no measurements', async () => {
    openPortal.mockResolvedValue(dashboard({ results: [] }));
    renderPortal();
    await openResults();

    expect(screen.getAllByText('Zatím tu nejsou žádná měření.').length).toBeGreaterThan(0);
    expect(screen.queryByText('Maximální výkon')).not.toBeInTheDocument();
  });
});

/*
 * Etapa 12, "ceny všude": the patient's appointments say what they cost. An
 * agreed price is shown as the plain amount - the patient sees their price,
 * never the list it was adjusted from.
 */
describe('prices in the patient portal', () => {
  it.each([['phone', VIEWPORTS.phone], ['iPad', VIEWPORTS.tablet], ['desktop', VIEWPORTS.desktop]])(
    '%s: the next visit, the other upcoming ones and the past ones each carry "Cena"',
    async (_n, width) => {
      setViewport(width);
      openPortal.mockResolvedValue(
        dashboard({
          appointments: [
            upcoming({ id: 'next', agreedPriceCzk: 1200, listPriceCzk: 1600 }),
            upcoming({ id: 'later', agreedPriceCzk: null, listPriceCzk: 1600 }),
          ],
          pastAppointments: [
            upcoming({ id: 'was', startUtc: '2026-01-05T09:00:00Z', endUtc: '2026-01-05T09:30:00Z', status: 'Completed', cancelUntilUtc: null }),
          ],
        }),
      );
      renderPortal();
      expect((await screen.findByTestId('price-line')).textContent?.replace(/\u00a0/g, ' ')).toBe('Cena: 1 200 Kč');
      await userEvent.click(screen.getByRole('button', { name: 'Termíny' }));
      const lines = await screen.findAllByTestId('price-line');
      expect(lines.map((l) => l.textContent?.replace(/\u00a0/g, ' '))).toEqual([
        'Cena: 1 200 Kč',
        'Cena: 1 600 Kč',
        'Cena na dotaz',
      ]);
      expect(screen.queryByText(/upraveno/)).not.toBeInTheDocument();
    },
  );

  it('offers neither a move nor a cancellation when the clinic switched them off', async () => {
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming({ canMove: false, cancelUntilUtc: null })] }));
    renderPortal();
    expect(await screen.findByText('Změnit nebo zrušit ho teď můžete jen telefonicky.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Zrušit termín' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Přesunout termín' })).not.toBeInTheDocument();
  });

  it('ends this device\'s sign-in on the server when the patient signs out', async () => {
    signOutHere.mockResolvedValue(undefined);
    openPortal.mockResolvedValue(dashboard());
    renderPortal();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Odhlásit' }))[0]);
    expect(signOutHere).toHaveBeenCalledExactlyOnceWith('tok-123');
  });

  it('names the club, and says the club pays instead of a price', async () => {
    openPortal.mockResolvedValue(
      dashboard({
        appointments: [
          upcoming({ id: 'next', clubName: 'Zkušební klub', clubPays: true, listPriceCzk: 1600 }),
          upcoming({ id: 'own', clubName: 'Zkušební klub', clubPays: false, listPriceCzk: 1600 }),
          upcoming({ id: 'plain', clubName: null, clubPays: false, listPriceCzk: 1600 }),
        ],
      }),
    );
    renderPortal();
    expect(await screen.findByTestId('club-line')).toHaveTextContent('Klub: Zkušební klub');
    expect(screen.getByTestId('price-line')).toHaveTextContent('Hradí klub');
    await userEvent.click(screen.getByRole('button', { name: 'Termíny' }));
    const prices = (await screen.findAllByTestId('price-line')).map((l) => l.textContent?.replace(/\u00a0/g, ' '));
    expect(prices).toEqual(['Hradí klub', 'Cena: 1 600 Kč', 'Cena: 1 600 Kč']);
    expect(screen.getAllByTestId('club-line')).toHaveLength(2);
  });
});

/* ── The four things a patient can do here themselves (30. 12. 2026) ── */

const me = (over: Partial<PortalMe> = {}): PortalMe => ({
  patientId: 'p-self', isSelf: true, signedInName: 'Jana Nováková', phone: '+420 600 000 000', children: [], paperwork: null, validity: null, ...over,
});
const child = { id: 'p-child', givenName: 'Tomáš', familyName: 'Novák', age: 11, accessUntil: '2033-05-01' };

describe('moving an appointment', () => {
  const at = (day: number, hour: string) => `2027-01-${String(day).padStart(2, '0')}T${hour}:00Z`;
  const free = [{ startUtc: at(18, '08:00'), endUtc: at(18, '09:00') }, { startUtc: at(19, '07:00'), endUtc: at(19, '08:00') }];

  it('is offered only where the server allows it', async () => {
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming({ canMove: true }), upcoming({ id: 'appt-2', canMove: false })] }));
    renderPortal(undefined, 'terminy');
    expect(await screen.findAllByRole('button', { name: 'Přesunout termín' })).toHaveLength(1);
  });

  it('shows the free days, names the chosen time on the button and re-reads the portal', async () => {
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming({ canMove: true })] }));
    portalFreeTimes.mockResolvedValue(free);
    movePortalAppointment.mockResolvedValue(undefined);
    renderPortal('tok-abc');
    await userEvent.click(await screen.findByRole('button', { name: 'Přesunout termín' }));
    const dialog = await screen.findByRole('dialog', { name: 'Přesunout termín' });
    await userEvent.click(await within(dialog).findByRole('button', { name: /19\. ?1\./ }));
    expect(within(dialog).getByRole('button', { name: 'Vyberte čas' })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: /^0?8:00$/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: /^Přesunout na .* v 0?8:00$/ }));

    await waitFor(() => expect(movePortalAppointment).toHaveBeenCalledWith('tok-abc', null, 'appt-1', at(19, '07:00')));
    expect(await screen.findByText(/Termín je přesunutý na/)).toBeInTheDocument();
    expect(openPortal).toHaveBeenCalledTimes(2);
  });

  it('shows two rows of days at a time and turns to the later ones without losing the first', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `2027-03-${String(i + 1).padStart(2, '0')}`);
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming({ canMove: true })] }));
    portalFreeTimes.mockResolvedValueOnce(twenty.map((d) => ({ startUtc: `${d}T08:00:00Z`, endUtc: `${d}T09:00:00Z` }))).mockResolvedValue([]);
    renderPortal();
    await userEvent.click(await screen.findByRole('button', { name: 'Přesunout termín' }));
    const dialog = await screen.findByRole('dialog', { name: 'Přesunout termín' });
    const days = () => within(within(dialog).getByRole('group', { name: 'Den' })).getAllByRole('button');
    expect(await within(dialog).findByRole('button', { name: 'Další dny' })).toBeInTheDocument();
    const first = days().map((d) => d.textContent);
    expect(first.length).toBeLessThan(20);
    expect(within(dialog).queryByRole('button', { name: 'Předchozí dny' })).toBeNull();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Další dny' }));
    expect(days().map((d) => d.textContent)).not.toEqual(first);
    expect(portalFreeTimes).toHaveBeenCalledTimes(1);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Předchozí dny' }));
    expect(days().map((d) => d.textContent)).toEqual(first);
  });

  it('asks for the free times again when somebody was faster', async () => {
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming({ canMove: true })] }));
    portalFreeTimes.mockResolvedValue(free);
    movePortalAppointment.mockRejectedValue(new PortalRequestError('Tento čas je už obsazený. Vyberte prosím jiný.', 409));
    renderPortal();
    await userEvent.click(await screen.findByRole('button', { name: 'Přesunout termín' }));
    const dialog = await screen.findByRole('dialog', { name: 'Přesunout termín' });
    await userEvent.click(await within(dialog).findByRole('button', { name: /^0?9:00$/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: /^Přesunout na/ }));
    expect(await within(dialog).findByText(/už obsazený/)).toBeInTheDocument();
    await waitFor(() => expect(portalFreeTimes).toHaveBeenCalledTimes(2));
    expect(await within(dialog).findByRole('button', { name: 'Vyberte čas' })).toBeDisabled();
  });
});

describe('what is to be filled in before a visit', () => {
  const paperwork = (kind: 'questionnaire' | 'registration') => ({ kind, appointmentId: 'appt-1', appointmentStartUtc: inAWeek.toISOString() });

  it('opens the questionnaire here, with nothing in the address', async () => {
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming()], me: me({ paperwork: paperwork('questionnaire') }) }));
    loadPortalQuestionnaire.mockRejectedValue(new PortalRequestError('Dotazník teď není k dispozici.', 404));
    renderPortal('tok-abc');
    await userEvent.click(await screen.findByRole('button', { name: 'Vyplnit dotazník' }));
    expect(loadPortalQuestionnaire).toHaveBeenCalledWith('tok-abc', null);
    expect(await screen.findByText('Dotazník teď není k dispozici.')).toBeInTheDocument();
  });

  it('leads an unfinished registration to its own form', async () => {
    openPortal.mockResolvedValue(dashboard({ me: me({ paperwork: paperwork('registration') }) }));
    openPortalRegistration.mockRejectedValue(new PortalRequestError('Zkuste to prosím později.', 429));
    renderPortal('tok-abc');
    await userEvent.click(await screen.findByRole('button', { name: 'Dokončit registraci' }));
    expect(openPortalRegistration).toHaveBeenCalledWith('tok-abc', null);
    expect(await screen.findByText('Zkuste to prosím později.')).toBeInTheDocument();
  });

  it('says nothing when nothing is missing, or an older server does not tell', async () => {
    openPortal.mockResolvedValue(dashboard({ appointments: [upcoming()] }));
    renderPortal();
    await screen.findByText('Sportovní prohlídka');
    expect(screen.queryByRole('button', { name: /Vyplnit dotazník|Dokončit registraci/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Platnost prohlídky')).not.toBeInTheDocument();
  });
});

describe('the validity of the examination', () => {
  const validity = (daysLeft: number, validUntil: string) => ({ examType: 'Komplexní prohlídka', lastExamDate: '2026-02-10', validUntil, daysLeft });

  it.each([[41, '2027-02-09', /do 9\. února 2027/], [-3, '2026-12-27', /skončila 27\. prosince 2026/]])('with %i days left says so and offers the booking', async (days, until, said) => {
    openPortal.mockResolvedValue(dashboard({ me: me({ validity: validity(days, until) }) }));
    renderPortal();
    const card = await screen.findByRole('region', { name: 'Platnost prohlídky' });
    expect(within(card).getByText(said)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Objednat další prohlídku' })).toBeInTheDocument();
  });
});

describe('contacts and children', () => {
  it('changes the e-mail with the password and shows the refusal at its field', async () => {
    openPortal.mockResolvedValue(dashboard({ email: 'jana@example.invalid', hasPassword: true, me: me() }));
    changePortalContacts.mockRejectedValueOnce(new PortalRequestError('', 400, { currentPassword: 'Heslo není správné.' })).mockResolvedValueOnce(undefined);
    renderPortal('tok-abc', 'ucet');
    await userEvent.click(await screen.findByRole('button', { name: 'Upravit e-mail' }));
    const box = screen.getByLabelText('Nový e-mail');
    await userEvent.clear(box);
    await userEvent.type(box, 'nova@example.invalid');
    await userEvent.type(screen.getByLabelText('Vaše heslo do portálu'), 'zkouska-hesla-1');
    await userEvent.click(screen.getByRole('button', { name: 'Uložit' }));
    expect(await screen.findByText('Heslo není správné.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Uložit' }));
    expect(await screen.findByText('E-mail je změněný. Přihlašujete se teď novou adresou.')).toBeInTheDocument();
    expect(changePortalContacts).toHaveBeenLastCalledWith('tok-abc', null, { email: 'nova@example.invalid', currentPassword: 'zkouska-hesla-1' });
  });

  it('opens a confirmed child without the password card and sends every request for the child', async () => {
    const childBoard = dashboard({ givenName: 'Tomáš', appointments: [upcoming({ id: 'appt-c' })], me: me({ patientId: 'p-child', isSelf: false, children: [child] }) });
    openPortal.mockImplementation((_t: string, person: string | null) => Promise.resolve(person === 'p-child' ? childBoard : dashboard({ me: me({ children: [child] }) })));
    cancelPortalAppointment.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPortal('tok-abc');
    await userEvent.click(await screen.findByRole('button', { name: /Tomáš/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Zrušit termín' }));
    await waitFor(() => expect(cancelPortalAppointment).toHaveBeenCalledWith('tok-abc', 'appt-c', 'p-child'));
    expect(screen.queryByText('Nastavte si heslo')).not.toBeInTheDocument();
    expect(openPortal).toHaveBeenLastCalledWith('tok-abc', 'p-child');
  });

  it('stays with the parent when the child is refused', async () => {
    openPortal.mockImplementation((_t: string, person: string | null) => Promise.resolve(person === null ? dashboard({ me: me({ children: [child] }) }) : null));
    renderPortal();
    await userEvent.click(await screen.findByRole('button', { name: /Tomáš/ }));
    expect(await screen.findByText(/Tyto údaje se nepodařilo otevřít/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Jana/ })).toHaveAttribute('aria-pressed', 'true');
  });
});
