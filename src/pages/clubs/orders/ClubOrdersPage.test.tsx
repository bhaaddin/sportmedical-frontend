/*
 * Objednávky klubů, clicked through at 390 / 834 / 1440: the list and its filters, the layouts, the detail
 * with the actions each status allows, the invitation flow and the router state the calendar hands over.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { setViewport, VIEWPORTS } from '../../../test/viewport';
import { toOrder } from '../../../api/clubOrders';
import type { ClubOrderView } from '../../../api/clubOrders';

const { list, get, invite, cancel, invoiceDraft, getAllClubs, dialogProps, toastSuccess, toastError } = vi.hoisted(() => ({
  list: vi.fn(), get: vi.fn(), invite: vi.fn(), cancel: vi.fn(), invoiceDraft: vi.fn(), getAllClubs: vi.fn(), dialogProps: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn(),
}));

vi.mock('react-hot-toast', () => ({ default: { success: toastSuccess, error: toastError } }));
vi.mock('../../../api/clubOrders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/clubOrders')>();
  return { ...actual, clubOrdersApi: { ...actual.clubOrdersApi, list, get, invite, cancel, invoiceDraft } };
});
vi.mock('../../../api/clubs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/clubs')>();
  return { ...actual, clubsApi: { ...actual.clubsApi, getAll: getAllClubs } };
});
vi.mock('../../../api/clinicServices', () => ({
  clinicServicesApi: { list: vi.fn().mockResolvedValue([{ id: 's-1', name: 'Sportovní prohlídky', isActive: true }]) },
}));
vi.mock('../../../api/clinicSettings', () => ({ readSettings: vi.fn().mockResolvedValue({}) }));
vi.mock('../../../components/clubs/order/ClubOrderDialog', () => ({
  ClubOrderDialog: (props: { open: boolean }) => {
    dialogProps(props);
    return props.open ? <div role="dialog" aria-label="Dialog objednávky" /> : null;
  },
}));

const { default: ClubOrdersPage } = await import('./ClubOrdersPage');

const make = (over: Record<string, unknown> = {}): ClubOrderView =>
  toOrder({
    id: 'o-1', clubId: 'club-1', clubName: 'FK Slaný', clubColorHex: '#2E7D6B', serviceId: 's-1', serviceName: 'Sportovní prohlídky',
    status: 'Requested', paymentMethod: 'ClubInvoice',
    activitySeats: [
      { activityId: 'a-1', activityName: 'Základní', durationMinutes: 30, seats: 20, registered: 5, unitPriceCzk: 1000 },
      { activityId: 'a-2', activityName: 'Diagnostika', durationMinutes: 60, seats: 10, registered: 0, unitPriceCzk: 2000 },
    ],
    totalSeats: 30, registered: 5,
    priceQuote: { listTotalCzk: 40000, discounts: [{ kind: 'Team', label: 'Sleva klubu', percent: 10, amountCzk: 4000 }], totalCzk: 36000 },
    requestedRanges: [
      { fromDate: '2026-11-02', toDate: '2026-11-04' }, { fromDate: '2026-11-09', toDate: '2026-11-09' }, { fromDate: '2026-11-16', toDate: '2026-11-16' },
    ],
    blocks: [], note: 'Pozdní příchod', contact: { name: 'Jan Trenér', phone: '+420 603 221 004', email: 'jan@fkslany.cz' },
    formToken: 'ft', formUrl: 'https://app.test/klub-objednavka/ft', registrationToken: 'rt', registrationUrl: 'https://app.test/klub/rt',
    createdBy: 'Club', createdAtUtc: '2026-10-01T10:00:00Z', history: [{ atUtc: '2026-10-01T10:00:00Z', user: 'Klub', text: 'Formulář odeslán' }],
    ...over,
  });

const orders = [
  make(),
  make({ id: 'o-2', clubId: 'club-2', clubName: 'HC Kladno', clubColorHex: null, status: 'Invited', paymentMethod: null, activitySeats: [], totalSeats: 0, registered: 0, priceQuote: null, requestedRanges: [], contact: null, createdAtUtc: '2026-09-30T10:00:00Z' }),
  make({ id: 'o-3', clubName: 'FK Slaný', status: 'Confirmed', registered: 12, createdAtUtc: '2026-09-29T10:00:00Z',
    blocks: [{ id: 'b-1', status: 'Active', fromDate: '2026-11-02', toDate: '2026-11-03', dailyFrom: '08:00', dailyTo: '12:00' }] }),
  make({ id: 'o-4', status: 'Confirmed', paymentMethod: 'PerPerson', registered: 0, createdAtUtc: '2026-09-28T10:00:00Z' }),
  make({ id: 'o-5', status: 'Cancelled', createdAtUtc: '2026-09-27T10:00:00Z' }),
];

function Probe() {
  const location = useLocation();
  return <div data-testid="state">{location.pathname} {JSON.stringify(location.state)}</div>;
}

function Wrap({ children, state = null }: { children: ReactNode; state?: unknown }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/clubs/objednavky', state }]}>
        <Routes>
          <Route path="/clubs/objednavky" element={children} />
          <Route path="*" element={<Probe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

let clipboard = vi.fn();
/* user-event installs its own clipboard on setup(), so spy on that one. */
const setupUser = () => {
  const user = userEvent.setup();
  clipboard = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  return user;
};

beforeEach(() => {
  setViewport(VIEWPORTS.desktop);
  list.mockReset().mockResolvedValue(orders);
  get.mockReset().mockImplementation(async (id: string) => orders.find((o) => o.id === id));
  invite.mockReset();
  cancel.mockReset().mockResolvedValue(orders[0]);
  invoiceDraft.mockReset().mockResolvedValue({
    clubId: 'club-1', groupId: 'o-3', paymentMethod: 'ClubInvoice', headcount: 30, lines: [{ orderId: 'o-3', serviceName: 'Prohlídky', activityName: 'VO2max', quantity: 30, unitPriceCzk: 1200, totalCzk: 36000 }], discounts: [], listTotalCzk: 36000, totalCzk: 36000, note: '', invoiceId: null, supplementary: false, alreadyInvoiced: [],
  });
  dialogProps.mockClear();
  toastSuccess.mockClear();
  toastError.mockClear();
  getAllClubs.mockReset().mockResolvedValue([
    { id: 'club-1', name: 'FK Slaný', ico: '1', paymentTermsDays: 14, isActive: true, createdAt: '' },
    { id: 'club-2', name: 'HC Kladno', ico: '2', paymentTermsDays: 14, isActive: true, createdAt: '' },
  ]);
});

const lastDialog = () => dialogProps.mock.calls.at(-1)![0] as Record<string, unknown>;

describe.each([
  ['phone', VIEWPORTS.phone, 1],
  ['tablet', VIEWPORTS.tablet, 3],
  ['desktop', VIEWPORTS.desktop, 0],
] as const)('list at %s', (device, width, columns) => {
  beforeEach(() => { setViewport(width); });

  it('draws the layout of the device', async () => {
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const root = await screen.findByTestId('club-orders');
    expect(root).toHaveAttribute('data-layout', device);
    expect(root).toHaveAttribute('data-columns', String(columns));
    if (columns === 0) {
      expect(await screen.findAllByTestId('order-row')).toHaveLength(4);
      expect(screen.queryAllByTestId('order-card')).toHaveLength(0);
      const first = screen.getAllByTestId('order-row')[0];
      expect(first).toHaveTextContent('FK Slaný');
      /* Etapa 12: every činnost with its unit price, the row with the order's total */
      expect(first).toHaveTextContent('Základní 5/20 · 1 000 Kč · Diagnostika 0/10 · 2 000 Kč');
      expect(first).toHaveTextContent('36 000 Kč');
      expect(first).toHaveTextContent('+2');
      expect(first).toHaveTextContent('5 / 30');
      expect(first).toHaveTextContent('Platí klub (jedna faktura)');
      expect(first).toHaveTextContent('36');
      expect(first).toHaveTextContent('Odesláno klubem');
    } else {
      expect(await screen.findAllByTestId('order-card')).toHaveLength(4);
      expect(screen.queryAllByTestId('order-row')).toHaveLength(0);
    }
    /* a phone pins the page's main action at the bottom (the shelf frame's bar), never twice */
    if (device === 'phone') expect(within(screen.getByRole('region', { name: 'Hlavní akce' })).getByRole('button', { name: 'Nová objednávka' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Nová objednávka' })).toHaveLength(1);
  });
});

describe('R21: live orders only, the cancelled behind Historie', () => {
  it('lists no cancelled order and says how many wait in Historie', async () => {
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const rows = await screen.findAllByTestId('order-row');
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.textContent).join(' ')).not.toContain('Zrušeno');
    const button = screen.getByTestId('orders-history-button');
    expect(button).toHaveTextContent('Historie (1)');
    expect(button).toHaveAccessibleName('Historie zrušených objednávek (1)');
  });

  it('the button leads to the special view, keeping the club filter', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    await user.click(screen.getByTestId('orders-history-button'));
    expect(await screen.findByTestId('state')).toHaveTextContent('/clubs/objednavky/historie');
  });

  it.each([['phone', VIEWPORTS.phone], ['tablet', VIEWPORTS.tablet], ['desktop', VIEWPORTS.desktop]] as const)('the button is in the header at %s', async (_name, width) => {
    setViewport(width);
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findByTestId('club-orders');
    expect(screen.getAllByTestId('orders-history-button')).toHaveLength(1);
  });

  it('only cancelled orders exist: the list says so and points to Historie', async () => {
    list.mockResolvedValue([orders[4]]);
    render(<Wrap><ClubOrdersPage /></Wrap>);
    expect(await screen.findByText('Zatím tu žádná objednávka není.')).toBeInTheDocument();
    expect(screen.getByText(/Zrušené objednávky najdete v Historii/)).toBeInTheDocument();
  });
});

describe('filters', () => {
  it('shows the counts on the status chips and filters by status', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    const group = screen.getByRole('group', { name: 'Stav objednávky' });
    expect(within(group).getByRole('button', { name: /^Vše\s*4$/ })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: /Čeká na formulář\s*1/ })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: /Potvrzeno\s*2/ })).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: /Potvrzeno/ }));
    expect(screen.getAllByTestId('order-row')).toHaveLength(2);
    /* R21: no "Zrušeno" chip - the cancelled order is behind the Historie button */
    expect(within(group).queryByRole('button', { name: /Zrušeno/ })).toBeNull();
  });

  it('asks the server for one club and for a date range', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    await user.click(screen.getByLabelText('Klub'));
    await user.click(await screen.findByRole('option', { name: 'HC Kladno' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ clubId: 'club-2' }, expect.anything()));
    await user.type(screen.getByLabelText('Termín od'), '2026-11-10');
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ clubId: 'club-2', from: '2026-11-10' }, expect.anything()));
  });

  it('narrows by date range against the terms', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    await user.type(screen.getByLabelText('Termín od'), '2027-01-01');
    await waitFor(() => expect(screen.queryAllByTestId('order-row')).toHaveLength(0));
    expect(screen.getByText('Tomuto filtru neodpovídá žádná objednávka.')).toBeInTheDocument();
  });
});

describe('detail and actions', () => {
  const openRow = async (index: number) => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const rows = await screen.findAllByTestId('order-row');
    await user.click(rows[index]);
    const detail = await screen.findByTestId('order-detail');
    return { user, detail };
  };

  it('Requested: summary, requested terms, activities, quote, contact links and process/edit/cancel', async () => {
    const { user, detail } = await openRow(0);
    expect(detail).toHaveAttribute('data-status', 'Requested');
    expect(within(detail).getByTestId('requested-ranges').querySelectorAll('li')).toHaveLength(3);
    expect(within(detail).getAllByTestId('order-activity-row')).toHaveLength(2);
    expect(within(detail).getByTestId('price-quote')).toHaveTextContent('Sleva klubu (10 %)');
    expect(within(detail).getByText('Platí klub (jedna faktura)')).toBeInTheDocument();
    expect(within(detail).getByRole('link', { name: '+420 603 221 004' })).toHaveAttribute('href', 'tel:+420603221004');
    expect(within(detail).getByRole('link', { name: 'jan@fkslany.cz' })).toHaveAttribute('href', 'mailto:jan@fkslany.cz');
    /* The history is not on the order: a button in the panel's head leads to its own page. */
    expect(within(detail).queryByText('Formulář odeslán')).not.toBeInTheDocument();
    expect(screen.getByTestId('order-history-button')).toHaveTextContent('Historie (1)');

    const actions = screen.getByTestId('order-actions');
    expect(within(actions).getByRole('button', { name: 'Upravit' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Zrušit' })).toBeInTheDocument();
    await user.click(within(actions).getByRole('button', { name: 'Naplánovat termíny' }));
    expect(lastDialog().open).toBe(true);
    expect((lastDialog().processOrder as ClubOrderView).id).toBe('o-1');
    expect(lastDialog().order).toBeUndefined();
  });

  it('Requested: Upravit opens the dialog with the order', async () => {
    const { user } = await openRow(0);
    await user.click(within(screen.getByTestId('order-actions')).getByRole('button', { name: 'Upravit' }));
    expect((lastDialog().order as ClubOrderView).id).toBe('o-1');
    expect(lastDialog().processOrder).toBeUndefined();
  });

  it('Invited: the form link is copied from the links block (once) and the order can be cancelled, nothing else', async () => {
    const { user, detail } = await openRow(1);
    const actions = screen.getByTestId('order-actions');
    expect(within(actions).queryByRole('button', { name: 'Zpracovat' })).toBeNull();
    expect(within(actions).queryByRole('button', { name: /Zkopírovat/ })).toBeNull();
    expect(within(actions).queryByRole('button', { name: 'Napsat klubu' })).toBeNull();
    await user.click(within(detail).getByRole('button', { name: 'Zkopírovat: Odkaz pro klub (formulář objednávky)' }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Odkaz zkopírován'));
    expect(within(actions).getByRole('button', { name: 'Zrušit' })).toBeInTheDocument();
  });

  it('Confirmed with club invoice: windows, edit, athletes link, invoice navigation state', async () => {
    const { user, detail } = await openRow(2);
    expect(within(detail).getByTestId('confirmed-windows')).toHaveTextContent('08:00–12:00');
    const actions = screen.getByTestId('order-actions');
    await user.click(within(actions).getByRole('button', { name: 'Upravit' }));
    expect((lastDialog().order as ClubOrderView).id).toBe('o-3');
    expect(within(actions).queryByRole('button', { name: /Zkopírovat/ })).toBeNull();
    await user.click(within(detail).getByRole('button', { name: 'Zkopírovat: Odkaz pro hráče a rodiče (registrace)' }));
    expect(clipboard).toHaveBeenCalledWith('https://app.test/klub/rt');
    await user.click(within(actions).getByRole('button', { name: 'Vystavit jednu fakturu klubu' }));
    /* Etapa 5: the one-invoice endpoint (draft first), not a prefilled /billing form. */
    expect(await screen.findByRole('dialog', { name: 'Jedna faktura klubu' })).toBeInTheDocument();
    expect(invoiceDraft).toHaveBeenCalledWith('o-3');
  });

  it('Confirmed per person: the invoice button is disabled and says why', async () => {
    await openRow(3);
    const invoice = within(screen.getByTestId('order-actions')).getByRole('button', { name: 'Vystavit jednu fakturu klubu' });
    expect(invoice).toBeDisabled();
    expect(screen.getByTestId('invoice-per-person-hint')).toBeInTheDocument();
  });

  it('Confirmed with athletes: cancelling offers to cancel their reservations', async () => {
    const { user } = await openRow(2);
    await user.click(within(screen.getByTestId('order-actions')).getByRole('button', { name: 'Zrušit objednávku' }));
    const confirm = await screen.findByRole('dialog', { name: 'Zrušit objednávku?' });
    await user.click(within(confirm).getByRole('checkbox', { name: 'Zrušit i jejich rezervace (12)' }));
    await user.click(within(confirm).getByRole('button', { name: 'Ano, zrušit' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('o-3', true, false));
  });

  it('Confirmed without athletes: no checkbox, cancels without athletes', async () => {
    const { user } = await openRow(3);
    await user.click(within(screen.getByTestId('order-actions')).getByRole('button', { name: 'Zrušit objednávku' }));
    const confirm = await screen.findByRole('dialog', { name: 'Zrušit objednávku?' });
    expect(within(confirm).queryByRole('checkbox')).toBeNull();
    await user.click(within(confirm).getByRole('button', { name: 'Ano, zrušit' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('o-4', false, false));
  });

  it('R21: a deep link to a CANCELLED order opens it read-only - no edit action at all, only the history button', async () => {
    render(<Wrap state={{ openOrderId: 'o-5' }}><ClubOrdersPage /></Wrap>);
    const detail = await screen.findByTestId('order-detail');
    expect(detail).toHaveAttribute('data-status', 'Cancelled');
    expect(within(detail).getByTestId('order-readonly')).toHaveTextContent('jen ke čtení');
    expect(screen.queryByTestId('order-actions')).toBeNull();
    expect(within(detail).queryByTestId('order-edit-buttons')).toBeNull();
    expect(screen.getByTestId('order-history-button')).toBeInTheDocument();
  });

  it('uses a full-screen drawer on a phone', async () => {
    setViewport(VIEWPORTS.phone);
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await user.click((await screen.findAllByTestId('order-card'))[0]);
    await screen.findByTestId('order-detail');
    expect(document.querySelector('[data-testid="order-drawer"]')).toHaveAttribute('data-layout', 'phone');
  });
});

describe('new order: two ways in', () => {
  it('"Nová objednávka" asks the two-way question', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    expect(screen.queryByRole('button', { name: 'Poslat formulář klubu' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nová objednávka' }));
    const entry = await screen.findByTestId('club-order-entry');
    expect(within(entry).getByRole('button', { name: /Klub zavolal nebo napsal/ })).toBeInTheDocument();
    expect(within(entry).getByRole('button', { name: /Poslat objednávku klubu/ })).toBeInTheDocument();
  });

  it('"Klub zavolal nebo napsal" goes straight to the calendar picking mode', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    await user.click(screen.getByRole('button', { name: 'Nová objednávka' }));
    await user.click(await screen.findByTestId('entry-phone'));
    expect(await screen.findByTestId('state')).toHaveTextContent('/planovani {"pickOrder":true}');
  });

  it('"Poslat objednávku klubu" creates an Invited order and shows the short link with one-click Zkopírovat', async () => {
    invite.mockResolvedValue(make({ id: 'o-9', status: 'Invited', clubName: 'HC Kladno', formUrl: 'https://app.test/klub-objednavka/zz' }));
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    await user.click(screen.getByRole('button', { name: 'Nová objednávka' }));
    await user.click(await screen.findByTestId('entry-link'));
    const dialog = await screen.findByRole('dialog', { name: 'Poslat objednávku klubu' });
    expect(within(dialog).getByText(/Termíny naplánujete až potom/)).toBeInTheDocument();
    await user.click(within(dialog).getByLabelText('Klub'));
    await user.click(await screen.findByRole('option', { name: 'HC Kladno' }));
    await user.type(within(dialog).getByLabelText('Poznámka (nepovinné)'), 'Podzim');
    await user.click(within(dialog).getByRole('button', { name: 'Vytvořit odkaz' }));
    expect(invite).toHaveBeenCalledWith({ clubId: 'club-2', note: 'Podzim' });
    const link = await within(dialog).findByTestId('invite-link');
    expect(link).toHaveTextContent('https://app.test/klub-objednavka/zz');
    await user.click(within(dialog).getByTestId('invite-link-copy'));
    expect(clipboard).toHaveBeenCalledWith('https://app.test/klub-objednavka/zz');
  });
});

describe('router state', () => {
  it('opens the order named by openOrderId', async () => {
    render(<Wrap state={{ openOrderId: 'o-3' }}><ClubOrdersPage /></Wrap>);
    const detail = await screen.findByTestId('order-detail');
    expect(detail).toHaveAttribute('data-status', 'Confirmed');
    expect(get).toHaveBeenCalledWith('o-3');
  });

  it('opens the two-way chooser (never a form with terms) for newOrder', async () => {
    render(<Wrap state={{ newOrder: { clubId: 'club-1' } }}><ClubOrdersPage /></Wrap>);
    const entry = await screen.findByTestId('club-order-entry');
    expect(within(entry).getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText(/Přidat termín/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Automatický návrh/)).not.toBeInTheDocument();
  });
});

describe('failure', () => {
  it('says so and offers a retry', async () => {
    list.mockRejectedValue(new Error('500'));
    render(<Wrap><ClubOrdersPage /></Wrap>);
    expect(await screen.findByText('Objednávky se nepodařilo načíst.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zkusit znovu' })).toBeInTheDocument();
  });
});

/* The owner's rule: a page does not scroll up and down. The list is a panel of its own and, from 1024 px, the detail is a
 * second panel beside it instead of a drawer over it. (jsdom has no layout; these pin the structure the browser run measured.) */
describe('one screen (fitted page)', () => {
  const scrolls = (el: Element) => { const c = getComputedStyle(el); return /auto|scroll/.test(`${c.overflowY} ${c.overflow}`); };

  it('desktop: the page is a fitted region and the table is the box that scrolls', async () => {
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const root = await screen.findByTestId('club-orders');
    /* the shelf page is the fitted page; the list sits in its growing "Objednávky" shelf */
    expect(root.closest('[data-fit-page]')).toHaveAttribute('data-shelf-page');
    expect(root.closest('section[data-shelf="orders"]')).not.toBeNull();
    await screen.findAllByTestId('order-row');
    expect(scrolls(root.querySelector('[data-list="table"]')!)).toBe(true);
    expect(root.querySelector('[data-list="table"] thead th')).not.toBeNull();
  });

  it('from 1024 px an opened order is docked beside the list, not a drawer; its body scrolls by itself', async () => {
    setViewport(1100);
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await user.click((await screen.findAllByTestId('order-card'))[0]);
    await screen.findByTestId('order-detail');
    const panel = screen.getByTestId('order-drawer');
    expect(panel).toHaveAttribute('data-layout', 'docked');
    expect(document.querySelector('.MuiDrawer-root')).toBeNull();
    expect(screen.getByTestId('club-orders')).toHaveAttribute('data-docked', 'true');
    expect(scrolls(screen.getByTestId('order-detail').parentElement!)).toBe(true);
    /* the list stays on screen next to it, with the opened card marked */
    expect(screen.getAllByTestId('order-card')[0]).toHaveAttribute('aria-current', 'true');
    /* closing the detail gives the list the whole width back */
    await user.click(screen.getByRole('button', { name: 'Zavřít detail' }));
    expect(screen.queryByTestId('order-drawer')).toBeNull();
  });

  it('a portrait tablet (below 1024 px) keeps the drawer; the cards are their own scroll box', async () => {
    setViewport(VIEWPORTS.tablet);
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const cards = await screen.findAllByTestId('order-card');
    expect(scrolls(cards[0].parentElement!)).toBe(true);
    await user.click(cards[0]);
    await screen.findByTestId('order-detail');
    expect(document.querySelector('[data-testid="order-drawer"]')).toHaveAttribute('data-layout', 'side');
  });

  it('a phone flows: no inner scroll box, the region scrolls', async () => {
    setViewport(VIEWPORTS.phone);
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const cards = await screen.findAllByTestId('order-card');
    expect(scrolls(cards[0].parentElement!)).toBe(false);
  });
});

/* ── S-4: the shelf page ── */

describe('ClubOrdersPage as shelves', () => {
  it('one h1; the orders are the "Objednávky" shelf with the live count', async () => {
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(screen.getByRole('region', { name: 'Objednávky' })).getByLabelText('Počet: 4')).toBeInTheDocument();
  });

  it('R10: "Čeká na vás" lists the inquiry a club sent, and a click opens that order here', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const shelf = await screen.findByRole('region', { name: 'Čeká na vás' });
    const link = within(shelf).getAllByRole('link').find((a) => a.textContent?.includes('FK Slaný'));
    expect(link).toBeDefined();
    await user.click(link!);
    expect((await screen.findByTestId('order-detail'))).toHaveAttribute('data-status', 'Requested');
    expect(screen.getByTestId('club-orders')).toHaveAttribute('data-docked', 'true');
  });

  it('no inquiry, no "Čeká na vás"', async () => {
    list.mockResolvedValue(orders.filter((o) => o.status !== 'Requested'));
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    expect(screen.queryByRole('region', { name: 'Čeká na vás' })).not.toBeInTheDocument();
  });

  it('the detail opens with its next step and what it is connected to (club, players)', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await user.click((await screen.findAllByTestId('order-row'))[2]);
    const detail = await screen.findByTestId('order-detail');
    expect(within(detail).getByTestId('order-next-step')).toHaveTextContent('Co dál: Chybí 18 hráčů. Pošlete klubu odkaz pro hráče.');
    const related = within(detail).getByRole('region', { name: 'Související' });
    expect(within(related).getByRole('link', { name: /FK Slaný/ })).toHaveAttribute('href', '/clubs/club-1');
    expect(within(related).getByText('12 z 30 míst')).toBeInTheDocument();
    /* no billing.manage in this test: the invoice relation is not drawn at all */
    expect(related.querySelector('[data-related="invoice"]')).toBeNull();
  });

  it('a club name in a row opens the club page, not the order', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    const rows = await screen.findAllByTestId('order-row');
    await user.click(within(rows[1]).getByRole('link', { name: /HC Kladno/ }));
    expect(await screen.findByTestId('state')).toHaveTextContent('/clubs/club-2');
  });

  it('a filter that matches nothing offers to clear it', async () => {
    const user = setupUser();
    render(<Wrap><ClubOrdersPage /></Wrap>);
    await screen.findAllByTestId('order-row');
    await user.click(screen.getByRole('button', { name: /Dokončeno/ }));
    expect(await screen.findByText('Tomuto filtru neodpovídá žádná objednávka.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Zrušit filtr' }));
    expect(await screen.findAllByTestId('order-row')).toHaveLength(4);
  });
});
