import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ValiditySettingsPage from './ValiditySettingsPage';
import { mock, SETTINGS, STEPS, TEMPLATES } from '../../validity/testSupport';
import { setViewport, VIEWPORTS } from '../../../test/viewport';

vi.mock('../../../api/client', async () => (await import('../../validity/testSupport')).mockedClientModule());
const clinic = vi.hoisted(() => vi.fn());
vi.mock('../../../api/clinicSettings', async (orig) => ({ ...(await orig<typeof import('../../../api/clinicSettings')>()), readPublicClinic: clinic }));

const U = '/api/v1/validity';
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/nastaveni/platnost-prohlidek']}><ValiditySettingsPage /></MemoryRouter>
  </QueryClientProvider>,
);

const body = (call: unknown[] | undefined) => call?.[1] as Record<string, unknown>;
const saveButton = () => screen.getAllByRole('button', { name: 'Uložit' })[0]!;

beforeEach(() => {
  [mock.get, mock.post, mock.put].forEach((m) => m.mockReset());
  clinic.mockReset();
  clinic.mockResolvedValue({ name: 'ZZ test klinika', email: 'zz@example.invalid', phone: '+420 000 000 000', address: '', bookingEnabled: true });
  localStorage.clear();
  localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage']));
  setViewport(VIEWPORTS.desktop);
  mock.serve({
    get: { [`${U}/settings`]: SETTINGS, [`${U}/steps`]: STEPS, [`${U}/templates`]: TEMPLATES },
    put: { [`${U}/settings`]: (() => SETTINGS), [`${U}/steps`]: (() => STEPS), [`${U}/templates`]: (() => TEMPLATES) },
    post: { [`${U}/preview`]: { subject: 'Náhled předmět', html: '<p>náhled</p>' }, [`${U}/steps/test-send`]: { sentTo: 'zz.test@example.invalid' } },
  });
});

const settingsPut = () => mock.put.mock.calls.find((call) => call[0] === `${U}/settings`);

describe('Platnost prohlídek - nastavení', () => {
  it('shows the five boards with the steps worded in plain Czech and nothing technical', async () => {
    renderPage();
    expect(await screen.findByText('Odesílání')).toBeInTheDocument();
    for (const title of ['Platnost', 'Připomínky', 'E-maily', 'Objednání']) expect(screen.getByRole('region', { name: title })).toBeInTheDocument();
    const rows = screen.getAllByTestId('step-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('30 dní před koncem platnosti')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('14 dní po konci platnosti')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Pošle e-mail: Před koncem platnosti')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Pošle e-mail: Po konci platnosti')).toBeInTheDocument();
    expect(within(rows[0]!).queryByRole('button', { name: 'Upravit text' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/\{\{|<p>/);
    expect(screen.getByRole('radio', { name: 'Naše online objednávání' })).toBeChecked();
    expect(saveButton()).toBeDisabled();
  });

  it('turns dirty on a change, discards it, and saves settings and steps', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    fireEvent.change(screen.getByLabelText('Nejvíc e-mailů za den'), { target: { value: '250' } });
    expect(saveButton()).toBeEnabled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Zahodit' })[0]!);
    expect(screen.getByLabelText('Nejvíc e-mailů za den')).toHaveValue(100);
    expect(saveButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Nejvíc e-mailů za den'), { target: { value: '250' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(3));
    // Texts and steps are saved before the settings, so sending is never switched on with texts the server refused.
    expect(mock.put.mock.calls.map((c) => c[0])).toEqual([`${U}/templates`, `${U}/steps`, `${U}/settings`]);
    // Each step carries the text of its kind.
    expect(body(mock.put.mock.calls[1]).items).toMatchObject([{ id: 's1', subject: 'Končí {{prohlidka.kdy}}' }, { id: 's2', subject: 'Skončila' }]);
    expect(body(mock.put.mock.calls[2])).toMatchObject({ dailyLimit: 250, enabled: false });
    expect(await screen.findByText('Nastavení uloženo.')).toBeInTheDocument();
  });

  it('asks before switching the automatic sending ON, and switches it OFF without asking', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    await userEvent.click(screen.getByRole('switch', { name: 'Automatické odesílání' }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ještě ne' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('switch', { name: 'Automatické odesílání' })).not.toBeChecked();

    await userEvent.click(screen.getByRole('switch', { name: 'Automatické odesílání' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Zapnout' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Automatické odesílání' })).toBeChecked());
    mock.put.mockImplementation((url: string, sent: unknown) => Promise.resolve({ data: url.endsWith('/settings') ? sent : url.endsWith('/templates') ? TEMPLATES : STEPS }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut())).toMatchObject({ enabled: true }));
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(3));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('switch', { name: 'Automatické odesílání' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Automatické odesílání' })).not.toBeChecked();
  });

  it('does not save invalid values and says where', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    fireEvent.change(screen.getByLabelText('Odesílat do'), { target: { value: '8' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Konec musí být později než začátek.')).toBeInTheDocument();
    expect(screen.getByText('Než půjde uložit, opravte označená místa.')).toBeInTheDocument();
    expect(mock.put).not.toHaveBeenCalled();
  });

  it('adds a reminder on a free day, and the last one cannot be removed', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    await userEvent.click(screen.getByRole('button', { name: 'Přidat připomínku' }));
    expect(screen.getAllByTestId('step-row')).toHaveLength(3);
    expect(screen.getByText('7 dní před koncem platnosti')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Odebrat připomínku 7 dní před koncem platnosti' }));
    await userEvent.click(screen.getByRole('button', { name: 'Odebrat připomínku 14 dní po konci platnosti' }));
    expect(screen.getByRole('button', { name: 'Odebrat připomínku 30 dní před koncem platnosti' })).toBeDisabled();
  });

  it('lets the days of a new reminder be typed freely and keeps the reminders in time order', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    await userEvent.click(screen.getByRole('button', { name: 'Přidat připomínku' }));
    const fresh = screen.getAllByTestId('step-row').find((row) => within(row).queryByText('7 dní před koncem platnosti', { selector: 'p' }) !== null)!;
    const days = within(fresh).getByLabelText('Počet dní');
    expect(days).not.toBeDisabled();
    await userEvent.clear(days);
    await userEvent.type(days, '40');
    expect(days).toHaveValue(40);
    await userEvent.tab();
    const order = screen.getAllByTestId('step-row').map((row) => row.querySelector('p')?.textContent);
    expect(order).toEqual(['40 dní před koncem platnosti', '30 dní před koncem platnosti', '14 dní po konci platnosti']);
  });

  it('refuses two reminders on the same day', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    const second = screen.getAllByTestId('step-row')[1]!;
    fireEvent.change(within(second).getByLabelText('Počet dní'), { target: { value: '30' } });
    await userEvent.click(within(second).getByRole('combobox', { name: 'Kdy' }));
    await userEvent.click(await screen.findByRole('option', { name: 'před koncem platnosti' }));
    await userEvent.click(saveButton());
    expect(await screen.findByText('Dva kroky nemohou přijít ve stejný den.')).toBeInTheDocument();
    expect(mock.put).not.toHaveBeenCalled();
  });

  it('adds and removes a kind of examination with its own months', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    await userEvent.click(screen.getByRole('button', { name: 'Přidat druh prohlídky' }));
    const names = screen.getAllByLabelText('Druh prohlídky');
    fireEvent.change(names[1]!, { target: { value: 'ZZ test druh' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut()).examTypes).toEqual([{ name: 'Sportovní', validityMonths: 24 }, { name: 'ZZ test druh', validityMonths: 12 }]));
  });

  it('takes a custom booking address only as https', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    await userEvent.click(screen.getByRole('radio', { name: 'Vlastní adresa' }));
    fireEvent.change(screen.getByLabelText('Adresa objednávání'), { target: { value: 'http://nope.invalid' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Zadejte celou adresu začínající https://')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Adresa objednávání'), { target: { value: 'https://rezervace.invalid/x' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut())).toMatchObject({ bookingUrl: 'https://rezervace.invalid/x' }));
  });

  it('previews the UNSAVED look after the typing stops, and a palette changes the colours', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    await waitFor(() => expect(screen.getByTestId('look-preview')).toBeInTheDocument(), { timeout: 4000 });
    mock.post.mockClear();
    await userEvent.click(screen.getByRole('button', { name: /Námořní/ }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/preview`, expect.objectContaining({ look: expect.objectContaining({ brandColor: '#1F3A5F' }) })), { timeout: 4000 });
    expect(screen.getByLabelText('Barva hlavičky (kód barvy)')).toHaveValue('#1F3A5F');
    expect(saveButton()).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Původní' }));
    expect(screen.getByLabelText('Barva hlavičky (kód barvy)')).toHaveValue('#445566');
  });

  it('switches the preview between phone and computer width', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    const preview = await screen.findByTestId('look-preview', undefined, { timeout: 4000 });
    expect(preview).toHaveStyle({ maxWidth: '100%' });
    await userEvent.click(screen.getByRole('button', { name: 'Telefon' }));
    expect(screen.getByTestId('look-preview')).toHaveStyle({ maxWidth: '375px' });
  });

  const openTextWithPhone = async () => {
    clinic.mockResolvedValue({ name: 'ZZ test klinika', email: 'zz@example.invalid', phone: '', address: '', bookingEnabled: true });
    mock.serve({
      get: {
        [`${U}/settings`]: SETTINGS, [`${U}/steps`]: STEPS,
        [`${U}/templates`]: { ...TEMPLATES, items: [{ ...TEMPLATES.items[0]!, bodyHtml: '<p>Volejte {{klinika.telefon}}</p>' }, TEMPLATES.items[1]!, TEMPLATES.items[2]!] },
      },
      post: { [`${U}/preview`]: { subject: 'Náhled', html: '<p>náhled</p>' } },
      put: { '/api/settings/bulk': {} },
    });
    renderPage();
    await screen.findByText('Odesílání');
    return screen.findByTestId('clinic-data-missing');
  };

  it('shows a missing clinic phone red in the preview and lets an administrator fill it on the spot', async () => {
    localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage', 'settings.clinic.manage']));
    const list = await openTextWithPhone();
    await waitFor(() => expect(mock.post.mock.calls.some(([url, body]) => url === `${U}/preview` && JSON.stringify(body).includes('data-missing=\\"phone\\"'))).toBe(true), { timeout: 4000 });
    await userEvent.click(within(list).getByRole('button', { name: /Telefon ordinace není nastavený/ }));
    const fill = await screen.findByRole('dialog', { name: 'Doplnit údaje ordinace' });
    await userEvent.type(within(fill).getByLabelText('Telefon ordinace'), '+420 111 222 333');
    await userEvent.click(within(fill).getByRole('button', { name: 'Uložit' }));
    await waitFor(() => expect(mock.put).toHaveBeenCalledWith('/api/settings/bulk', { 'pub.contactPhone': '+420 111 222 333' }));
  });

  it('lists a missing clinic phone without a fill button for staff who may not change Údaje ordinace', async () => {
    const list = await openTextWithPhone();
    expect(list).toHaveTextContent('Telefon ordinace není nastavený');
    expect(list).toHaveTextContent('majitel nebo správce');
    expect(within(list).queryByRole('button')).toBeNull();
  });

  it('switches between the three texts, previews exactly the chosen one, and sends a test of it', async () => {
    renderPage();
    await screen.findByText('Odesílání');
    expect(screen.getByRole('button', { name: 'Oslovení' })).toBeInTheDocument();
    expect(screen.getByTestId('kind-users')).toHaveTextContent('30 dní před koncem platnosti');
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/preview`, expect.objectContaining({ step: expect.objectContaining({ offsetDays: -30, subject: 'Končí {{prohlidka.kdy}}' }) })), { timeout: 4000 });

    await userEvent.click(screen.getByRole('button', { name: 'Po konci platnosti' }));
    expect(screen.getByTestId('kind-users')).toHaveTextContent('14 dní po konci platnosti');
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/preview`, expect.objectContaining({ step: expect.objectContaining({ offsetDays: 14, subject: 'Skončila' }) })), { timeout: 4000 });
    expect(screen.getByText('Takhle přijde e-mail „Po konci platnosti“')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'V den konce platnosti' }));
    expect(screen.getByTestId('kind-users')).toHaveTextContent('žádná připomínka');
    await userEvent.click(screen.getByRole('button', { name: 'Poslat zkušební e-mail' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/steps/test-send`, expect.objectContaining({ step: expect.objectContaining({ offsetDays: 0, subject: 'Dnes končí' }) })));
    expect(await screen.findByText('Zkušební e-mail odeslán na zz.test@example.invalid.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{\{/);
  });

  it('is one calm notice when the server does not know the module', async () => {
    mock.serve({ get: {} });
    renderPage();
    expect(await screen.findByTestId('validity-not-deployed')).toHaveTextContent('Modul ještě není na serveru zapnutý');
    expect(screen.queryByText('Odesílání')).toBeNull();
  });

  it('offers a retry when loading fails for another reason', async () => {
    mock.serve({ get: { [`${U}/settings`]: new Error('x'), [`${U}/steps`]: STEPS, [`${U}/templates`]: TEMPLATES } });
    renderPage();
    expect(await screen.findByText('Nastavení se nepodařilo načíst.')).toBeInTheDocument();
  });

  it('lays out on a phone and a tablet', async () => {
    for (const width of [VIEWPORTS.phone, VIEWPORTS.tablet]) {
      setViewport(width);
      const view = renderPage();
      expect(await screen.findByText('Odesílání')).toBeInTheDocument();
      view.unmount();
    }
  });
});
