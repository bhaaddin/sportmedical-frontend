/* E-maily rezervace: the switches, the time of arrival, the designer shared with the reminders, saving and an older server. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { setViewport, VIEWPORTS } from '../../../test/viewport';
import { serializeKind } from '../validity/designer/designModel';
import { resetUploadCache } from '../validity/designer/emailBuild';
import { freshBooking } from './bookingDesign';
import BookingEmailsPage from './BookingEmailsPage';
import { ALL_KINDS, BOOKING_CODE, BOOKING_KINDS, CLUB_KINDS } from './bookingKinds';

const { get, post, put } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('../../../api/client', () => {
  const client = { get, post, put, delete: vi.fn() };
  return { default: client, client };
});
const clinic = vi.hoisted(() => vi.fn());
vi.mock('../../../api/clinicSettings', async (orig) => ({ ...(await orig<typeof import('../../../api/clinicSettings')>()), readPublicClinic: clinic, readSettings: () => Promise.resolve({}), saveSettings: () => Promise.resolve() }));
vi.mock('../validity/refreshMap', async (orig) => ({ ...(await orig<typeof import('../validity/refreshMap')>()), needsRefresh: () => false }));
vi.mock('../validity/designer/browserImages', () => ({
  createBrowserImages: () => ({ icon: (n: string, c: string) => `data:image/png;base64,${btoa(n + c)}`, monogram: () => 'data:image/png;base64,AAAA', map: () => 'data:image/jpeg;base64,BBBB', settled: () => Promise.resolve() }),
  readImageFile: vi.fn(),
  ensureEmailFonts: () => Promise.resolve(),
}));

const U = '/api/email-templates/designs';
const designs = (saved: boolean) => ({
  items: ALL_KINDS.map((kind) => ({
    code: BOOKING_CODE[kind], subject: saved ? 'P' : null, html: saved ? '<html></html>' : null, designJson: saved ? serializeKind(freshBooking(kind)) : null, autoSend: kind !== 'remind', version: 1, updatedAt: null,
  })),
  arrivalMinutes: 10,
});
const missing = () => new AxiosError('x', 'ERR', undefined, undefined, { status: 404, data: {} } as never);

const serve = (saved: boolean) => {
  get.mockImplementation((url: string) => (url === U ? Promise.resolve({ data: designs(saved) }) : Promise.reject(missing())));
  post.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/assets') ? { url: 'https://api.invalid/a.png' } : { sentTo: 'zz.test@example.invalid' } }));
  put.mockImplementation((url: string, sent: { items: Array<Record<string, unknown>>; arrivalMinutes: number }) => Promise.resolve({
    data: url !== U ? null : { arrivalMinutes: sent.arrivalMinutes, items: designs(true).items.map((i) => ({ ...i, ...sent.items.find((s) => s.code === i.code) })) },
  }));
};

const show = (at = '/nastaveni/emaily-rezervace', club = false) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[at]}><BookingEmailsPage club={club} /></MemoryRouter>
  </QueryClientProvider>,
);
const saveButton = () => screen.getAllByRole('button', { name: 'Uložit' })[0]!;
const ready = () => screen.findByRole('button', { name: 'Zrušení' }, { timeout: 5000 });

beforeEach(() => {
  resetUploadCache();
  [get, post, put, clinic].forEach((m) => m.mockReset());
  clinic.mockResolvedValue({ name: 'ZZ klinika', email: 'zz@example.invalid', phone: '+420 000 000 000', address: 'ZZ ulice 1, Praha', bookingEnabled: true, openingHours: 'Po–Pá 8:00–16:00' });
  localStorage.clear();
  localStorage.setItem('permissions', JSON.stringify(['communication.manage']));
  setViewport(VIEWPORTS.desktop);
  serve(true);
});

describe('E-maily rezervace', () => {
  it('saves only a changed switch, without drawing the e-mails again', async () => {
    show();
    await ready();
    await userEvent.click(screen.getByRole('switch', { name: 'Posílat: Připomínka termínu' }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledWith('/api/email-templates/booking-reminder/auto-send', { enabled: true }));
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('says that the old text still goes out, and the first save stores all four designed e-mails', async () => {
    serve(false);
    show();
    await ready();
    expect(screen.getByTestId('booking-not-designed')).toBeInTheDocument();
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalled());
    const [url, sent] = put.mock.calls[0] as [string, { items: Array<{ code: string; html: string }>; arrivalMinutes: number }];
    expect(url).toBe(U);
    expect(sent.items.map((i) => i.code)).toEqual(BOOKING_KINDS.map((k) => BOOKING_CODE[k]));
    expect(sent.items.every((i) => i.html.includes('{{termin.nazev}}') && !i.html.includes('data:image'))).toBe(true);
    await waitFor(() => expect(screen.queryByTestId('booking-not-designed')).toBeNull());
  });

  it('takes only whole minutes for the arrival', async () => {
    show();
    await ready();
    const field = screen.getByLabelText('Příchod na recepci před termínem');
    fireEvent.change(field, { target: { value: '12.5' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Zadejte celé číslo od 0 do 120.')).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '15' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledWith(U, { items: [], arrivalMinutes: 15 }));
  });

  it('opens the e-mail named in the address, with its own parts and the shared contact and map', async () => {
    show('/nastaveni/emaily-rezervace?email=booking-cancelled');
    await ready();
    expect(await screen.findByRole('button', { name: /Důvod zrušení/ })).toBeInTheDocument();
    expect(screen.queryByText('Co si vzít s sebou')).toBeNull();
    expect(screen.getAllByText('vždy zobrazeno')).toHaveLength(1);
  });

  it('shows the case with a reason when its part is opened', async () => {
    show('/nastaveni/emaily-rezervace?email=booking-cancelled');
    await ready();
    const cases = screen.getByRole('group', { name: 'Situace v náhledu' });
    expect(within(cases).getByRole('button', { name: 'Bez důvodu' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(await screen.findByRole('button', { name: /Důvod zrušení/ }));
    expect(within(cases).getByRole('button', { name: 'S důvodem' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the change whose text is being written, and sends that one as a test', async () => {
    show('/nastaveni/emaily-rezervace?email=booking-rescheduled');
    await ready();
    const cases = screen.getByRole('group', { name: 'Situace v náhledu' });
    expect(within(cases).getByRole('button', { name: 'Termín' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: /Předmět a náhled/ }));
    fireEvent.focus(await screen.findByRole('textbox', { name: 'Předmět – změna činnosti' }));
    expect(within(cases).getByRole('button', { name: 'Činnost' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: /Poslat zkušební/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(`${U}/test-send`, expect.objectContaining({ code: 'booking-rescheduled', situation: 1 })));
  });

  it('sends the design on screen as a test', async () => {
    show('/nastaveni/emaily-rezervace?email=booking-reminder');
    await ready();
    await userEvent.click(screen.getByRole('button', { name: /Poslat zkušební/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(`${U}/test-send`, expect.objectContaining({ code: 'booking-reminder' })));
  });

  it('is calm on a server that does not know the e-mails yet', async () => {
    get.mockRejectedValue(missing());
    show();
    expect(await screen.findByText(/Server tuto funkci zatím nemá/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Uložit' })).toBeNull();
  });
});

describe('E-maily klubům', () => {
  const showClubs = () => show('/nastaveni/emaily-kluby', true);

  it('has a switch for the three that go by themselves, none for the link sent by hand, and nothing about a patient', async () => {
    showClubs();
    await ready();
    expect(screen.getByRole('heading', { name: 'E-maily klubům' })).toBeInTheDocument();
    expect(screen.getAllByRole('switch', { name: /^Posílat: / }).map((s) => s.getAttribute('aria-label'))).toEqual([
      'Posílat: Potvrzení s odkazem pro hráče', 'Posílat: Změna termínů', 'Posílat: Zrušení objednávky',
    ]);
    expect(screen.getByText(/Posíláte ho sami tlačítkem/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Příchod na recepci před termínem')).toBeNull();
    expect(screen.queryByText('Paní Nováková')).toBeNull();
  });

  it('the first save stores the four club e-mails and leaves the patients\' alone', async () => {
    serve(false);
    showClubs();
    await ready();
    expect(screen.getByTestId('booking-not-designed')).toHaveTextContent('Klubům zatím odcházejí původní textové e-maily.');
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalled());
    const [, sent] = put.mock.calls[0] as [string, { items: Array<{ code: string; html: string }> }];
    expect(sent.items.map((i) => i.code)).toEqual(CLUB_KINDS.map((k) => BOOKING_CODE[k]));
    expect(sent.items.every((i) => i.html.includes('{{klub.nazev}}'))).toBe(true);
  });
});
