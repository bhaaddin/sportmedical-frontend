import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ValiditySettingsPage from './ValiditySettingsPage';
import { freshKind, KIND_IDS, serializeKind } from './designer/designModel';
import { mock, SETTINGS, STEPS, TEMPLATES } from '../../validity/testSupport';
import { setViewport, VIEWPORTS } from '../../../test/viewport';
import { resetUploadCache } from './designer/emailBuild';

vi.mock('../../../api/client', async () => (await import('../../validity/testSupport')).mockedClientModule());
const clinic = vi.hoisted(() => vi.fn());
vi.mock('../../../api/clinicSettings', async (orig) => ({ ...(await orig<typeof import('../../../api/clinicSettings')>()), readPublicClinic: clinic }));
// jsdom cannot draw: the pictures of the e-mail are small fixed data URLs here.
vi.mock('./designer/browserImages', () => ({
  createBrowserImages: () => ({
    icon: (name: string, color: string, style: string) => `data:image/png;base64,${btoa(`${name}${color}${style}`)}`,
    monogram: (text: string) => `data:image/png;base64,${btoa(`mono${text}`)}`,
    map: () => `data:image/jpeg;base64,${btoa('map')}`,
    settled: () => Promise.resolve(),
  }),
  readImageFile: vi.fn(),
  ensureEmailFonts: () => Promise.resolve(),
}));

const U = '/api/v1/validity';
const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/nastaveni/platnost-prohlidek']}><ValiditySettingsPage /></MemoryRouter>
  </QueryClientProvider>,
);

const body = (call: unknown[] | undefined) => call?.[1] as Record<string, unknown>;
const saveButton = () => screen.getAllByRole('button', { name: 'Uložit' })[0]!;
const AFTER_ASSET = 'https://api.invalid/api/public/validity/assets/abc.png';

/** The four e-mails as the server holds them once the designer has saved them. */
const DESIGNED = {
  ...TEMPLATES,
  items: KIND_IDS.map((kind) => ({
    kind, subject: `Předmět ${kind}`, bodyHtml: '<p>x</p>', designJson: serializeKind(freshKind(kind)),
    html: '<html>{{odkaz.odhlasit}}</html>', plan: [{ offsetDays: -30, html: '<td>x</td>' }],
  })),
};
const SETTINGS_V2 = { ...SETTINGS, followUp: { verifyHereDays: 14, pauseElsewhereDays: 30, elsewhereGraceDays: 1 } };

const serve = (templates: unknown = DESIGNED, settings: unknown = SETTINGS_V2) => {
  mock.serve({
    get: { [`${U}/settings`]: settings, [`${U}/steps`]: STEPS, [`${U}/templates`]: templates as never },
    put: { [`${U}/settings`]: (() => settings), [`${U}/steps`]: (() => STEPS), [`${U}/templates`]: (() => templates) },
    post: { [`${U}/assets`]: { url: AFTER_ASSET }, [`${U}/steps/test-send`]: { sentTo: 'zz.test@example.invalid' } },
  });
  mock.put.mockImplementation((url: string, sent: unknown) => Promise.resolve({
    data: url.endsWith('/settings') ? sent : url.endsWith('/templates') ? { items: (sent as { items: unknown[] }).items, placeholders: [] } : STEPS,
  }));
};

beforeEach(() => {
  resetUploadCache();
  [mock.get, mock.post, mock.put].forEach((m) => m.mockReset());
  clinic.mockReset();
  clinic.mockResolvedValue({ name: 'ZZ test klinika', email: 'zz@example.invalid', phone: '+420 000 000 000', address: 'ZZ ulice 1, Praha', bookingEnabled: true, openingHours: 'Po–Pá 8:00–16:00' });
  localStorage.clear();
  localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage']));
  setViewport(VIEWPORTS.desktop);
  serve();
});

const settingsPut = () => mock.put.mock.calls.find((call) => call[0] === `${U}/settings`);
const templatesPut = () => body(mock.put.mock.calls.find((call) => call[0] === `${U}/templates`)).items as Array<Record<string, unknown>>;
const waitReady = async () => { await screen.findByText('Odesílání'); await screen.findByRole('button', { name: 'Před koncem' }, { timeout: 5000 }); };

describe('Platnost prohlídek - nastavení', () => {
  it('shows the boards with the steps worded in plain Czech and nothing technical', async () => {
    renderPage();
    await waitReady();
    for (const title of ['Platnost', 'Připomínky', 'Když pacient odpoví', 'E-maily', 'Objednání']) expect(screen.getByRole('region', { name: title })).toBeInTheDocument();
    const rows = screen.getAllByTestId('step-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('30 dní před koncem platnosti')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('14 dní po konci platnosti')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Pošle e-mail: Před koncem platnosti')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Pošle e-mail: Po konci platnosti')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Naše online objednávání' })).toBeChecked();
    expect(saveButton()).toBeDisabled();
  });

  it('turns dirty on a change, discards it, and saves e-mails, steps and settings in that order', async () => {
    renderPage();
    await waitReady();
    fireEvent.change(screen.getByLabelText('Nejvíc e-mailů za den'), { target: { value: '250' } });
    expect(saveButton()).toBeEnabled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Zahodit' })[0]!);
    expect(screen.getByLabelText('Nejvíc e-mailů za den')).toHaveValue(100);
    expect(saveButton()).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Nejvíc e-mailů za den'), { target: { value: '250' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(2));
    // The e-mails were not touched, so they are not drawn and sent again.
    expect(mock.put.mock.calls.map((c) => c[0])).toEqual([`${U}/steps`, `${U}/settings`]);
    // Each step carries the text of its kind.
    expect(body(mock.put.mock.calls[0]).items).toMatchObject([{ id: 's1', subject: 'Předmět before' }, { id: 's2', subject: 'Předmět after' }]);
    expect(body(mock.put.mock.calls[1])).toMatchObject({ dailyLimit: 250, enabled: false });
    expect(await screen.findByText('Nastavení uloženo.')).toBeInTheDocument();
  });

  it('asks before switching the automatic sending ON, and switches it OFF without asking', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('switch', { name: 'Automatické odesílání' }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ještě ne' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('switch', { name: 'Automatické odesílání' })).not.toBeChecked();

    await userEvent.click(screen.getByRole('switch', { name: 'Automatické odesílání' }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Zapnout' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Automatické odesílání' })).toBeChecked());
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut())).toMatchObject({ enabled: true }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('switch', { name: 'Automatické odesílání' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Automatické odesílání' })).not.toBeChecked();
  });

  it('does not save invalid values and says where', async () => {
    renderPage();
    await waitReady();
    fireEvent.change(screen.getByLabelText('Odesílat do'), { target: { value: '8' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Konec musí být později než začátek.')).toBeInTheDocument();
    expect(screen.getByText('Než půjde uložit, opravte označená místa.')).toBeInTheDocument();
    expect(mock.put).not.toHaveBeenCalled();
  });

  it('adds a reminder on a free day, and the last one cannot be removed', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: 'Přidat připomínku' }));
    expect(screen.getAllByTestId('step-row')).toHaveLength(3);
    expect(screen.getByText('7 dní před koncem platnosti')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Odebrat připomínku 7 dní před koncem platnosti' }));
    await userEvent.click(screen.getByRole('button', { name: 'Odebrat připomínku 14 dní po konci platnosti' }));
    expect(screen.getByRole('button', { name: 'Odebrat připomínku 30 dní před koncem platnosti' })).toBeDisabled();
  });

  it('lets the days of a new reminder be typed freely and keeps the reminders in time order', async () => {
    renderPage();
    await waitReady();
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
    await waitReady();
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
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: 'Přidat druh prohlídky' }));
    const names = screen.getAllByLabelText('Druh prohlídky');
    fireEvent.change(names[1]!, { target: { value: 'ZZ test druh' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut()).examTypes).toEqual([{ name: 'Sportovní', validityMonths: 24 }, { name: 'ZZ test druh', validityMonths: 12 }]));
  });

  it('takes a custom booking address only as https', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('radio', { name: 'Vlastní adresa' }));
    fireEvent.change(screen.getByLabelText('Adresa objednávání'), { target: { value: 'http://nope.invalid' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Zadejte celou adresu začínající https://')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Adresa objednávání'), { target: { value: 'https://rezervace.invalid/x' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut())).toMatchObject({ bookingUrl: 'https://rezervace.invalid/x' }));
  });

  it('is one calm notice when the server does not know the module', async () => {
    mock.serve({ get: {} });
    renderPage();
    expect(await screen.findByTestId('validity-not-deployed')).toHaveTextContent('Modul ještě není na serveru zapnutý');
    expect(screen.queryByText('Odesílání')).toBeNull();
  });

  it('offers a retry when loading fails for another reason', async () => {
    mock.serve({ get: { [`${U}/settings`]: new Error('x'), [`${U}/steps`]: STEPS, [`${U}/templates`]: DESIGNED } });
    renderPage();
    expect(await screen.findByText('Nastavení se nepodařilo načíst.')).toBeInTheDocument();
  });

  it('lays out on a phone and a tablet, with the panel above the preview on a phone', async () => {
    for (const width of [VIEWPORTS.phone, VIEWPORTS.tablet]) {
      setViewport(width);
      const view = renderPage();
      await waitReady();
      const panel = screen.getByText('Všeobecné nastavení');
      const preview = screen.getByTitle('Náhled e-mailu');
      // the settings come first in the page, the preview after them
      expect(panel.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      view.unmount();
    }
  });
});

describe('Když pacient odpoví', () => {
  it('has the three deadlines in plain sentences, with the server\'s values', async () => {
    renderPage();
    await waitReady();
    const block = screen.getByTestId('follow-up');
    expect(block).toHaveTextContent('Termín u vás: když ho do');
    expect(block).toHaveTextContent('dní nenajdeme v našem kalendáři, připomínky pokračují.');
    expect(block).toHaveTextContent('Termín jinde bez data: připomínky pozastavíme na');
    expect(block).toHaveTextContent('pak pošleme jeden kontrolní e-mail (vzor Kontrola).');
    expect(block).toHaveTextContent('Termín jinde s datem:');
    expect(block).toHaveTextContent('den po termínu bereme prohlídku jako absolvovanou – nová platnost od toho dne.');
    expect(screen.getByLabelText('Dní na ověření termínu u vás')).toHaveValue(14);
    expect(screen.getByLabelText('Dní pauzy při termínu jinde bez data')).toHaveValue(30);
    expect(screen.getByLabelText('Dní po termínu jinde')).toHaveValue(1);
  });

  it('saves the three numbers with the settings', async () => {
    renderPage();
    await waitReady();
    fireEvent.change(screen.getByLabelText('Dní na ověření termínu u vás'), { target: { value: '21' } });
    fireEvent.change(screen.getByLabelText('Dní pauzy při termínu jinde bez data'), { target: { value: '45' } });
    fireEvent.change(screen.getByLabelText('Dní po termínu jinde'), { target: { value: '0' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(body(settingsPut())).toMatchObject({ followUp: { verifyHereDays: 21, pauseElsewhereDays: 45, elsewhereGraceDays: 0 } }));
  });

  it('reads settings without the block as the defaults, and refuses numbers out of range', async () => {
    serve(DESIGNED, SETTINGS);
    renderPage();
    await waitReady();
    expect(screen.getByLabelText('Dní na ověření termínu u vás')).toHaveValue(14);
    fireEvent.change(screen.getByLabelText('Dní na ověření termínu u vás'), { target: { value: '91' } });
    fireEvent.change(screen.getByLabelText('Dní pauzy při termínu jinde bez data'), { target: { value: '181' } });
    fireEvent.change(screen.getByLabelText('Dní po termínu jinde'), { target: { value: '31' } });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Zadejte 1 až 90 dní.')).toBeInTheDocument();
    expect(screen.getByText('Zadejte 1 až 180 dní.')).toBeInTheDocument();
    expect(screen.getByText('Zadejte 0 až 30 dní.')).toBeInTheDocument();
    expect(mock.put).not.toHaveBeenCalled();
    // settings that had no block are saved with the defaults filled in
    fireEvent.change(screen.getByLabelText('Dní na ověření termínu u vás'), { target: { value: '14' } });
    fireEvent.change(screen.getByLabelText('Dní pauzy při termínu jinde bez data'), { target: { value: '30' } });
    fireEvent.change(screen.getByLabelText('Dní po termínu jinde'), { target: { value: '1' } });
    expect(saveButton()).toBeDisabled();
  });
});

describe('e-mailový designer', () => {
  it('has the four e-mails and says what each is for', async () => {
    renderPage();
    await waitReady();
    for (const name of ['Před koncem', 'V den konce', 'Po konci', 'Kontrola']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Použít stejný vzhled pro všechny' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Kontrola' }));
    expect(screen.getAllByText(/Kontrola po pauze: „Proběhla už prohlídka\?“/).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/\{\{(?!plan)/);
  });

  it('draws the sample client into the preview, with the real clinic data and without the sample being saved', async () => {
    renderPage();
    await waitReady();
    const frame = await screen.findByTitle('Náhled e-mailu');
    await waitFor(() => expect(frame.getAttribute('srcdoc')).toContain('ZZ test klinika'), { timeout: 4000 });
    const doc = frame.getAttribute('srcdoc') ?? '';
    expect(doc).toContain('Dobrý den, pane Nováku');
    expect(doc).toContain('data-sec="intro"');
    expect(doc).toContain('Po–Pá');
    await userEvent.click(screen.getByRole('button', { name: 'Paní Nováková' }));
    await waitFor(() => expect(screen.getByTitle('Náhled e-mailu').getAttribute('srcdoc')).toContain('paní Nováková'), { timeout: 4000 });
    await userEvent.click(screen.getByRole('button', { name: 'Tmavý režim' }));
    await waitFor(() => expect(screen.getByTitle('Náhled e-mailu').getAttribute('srcdoc')).toContain('force-dark'), { timeout: 4000 });
    expect(screen.getByTestId('inbox-line')).toHaveTextContent('Blíží se čas pravidelné sportovní prohlídky');
  });

  it('the date in the subject can be switched off, and that is what is saved', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: /Předmět a náhled v e-mailové schránce/ }));
    expect(screen.getByTestId('inbox-line')).toHaveTextContent('Platnost do 24. 1. 2027 · Blíží se čas');
    await userEvent.click(screen.getByRole('button', { name: 'Bez data' }));
    expect(screen.getByTestId('inbox-line')).not.toHaveTextContent('24. 1. 2027');
    await userEvent.click(saveButton());
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(3));
    const items = templatesPut();
    expect(items[0]!.subject).toBe('Blíží se čas pravidelné sportovní prohlídky');
    expect(items[1]!.subject).toBe('Dnes končí platnost Vaší sportovní prohlídky ({{prohlidka.platnost_do}})');
  });

  it('a change of a text makes the page dirty and is saved as designJson, subject and the rendered html', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: /Předmět a náhled v e-mailové schránce/ }));
    const subject = screen.getByRole('textbox', { name: 'Předmět e-mailu' });
    subject.innerHTML = 'Zkouška <span class="chip" contenteditable="false" data-ph="klient.jmeno">Jméno klienta</span>';
    fireEvent.input(subject);
    expect(saveButton()).toBeEnabled();
    await userEvent.click(saveButton());
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(3));
    expect(mock.put.mock.calls.map((c) => c[0])).toEqual([`${U}/templates`, `${U}/steps`, `${U}/settings`]);
    const items = templatesPut();
    expect(items.map((i) => i.kind)).toEqual(['before', 'on', 'after', 'check']);
    const before = items[0]!;
    expect(before.subject).toBe('Platnost do {{prohlidka.platnost_do}} · Zkouška {{klient.jmeno}}');
    expect(String(before.html)).toContain('{{odkaz.odhlasit}}');
    expect(String(before.html)).not.toContain('data:');
    expect(String(before.html)).toContain(AFTER_ASSET);
    expect(JSON.parse(String(before.designJson)).designs.motiv1.subject).toContain('{{klient.jmeno}}');
    expect((before.plan as Array<{ offsetDays: number }>).map((p) => p.offsetDays)).toEqual([-30, 14]);
    // the steps carry the plain text of their kind
    expect(body(mock.put.mock.calls[1]).items).toMatchObject([{ subject: 'Platnost do {{prohlidka.platnost_do}} · Zkouška {{klient.jmeno}}' }, { subject: 'Platnost Vaší prohlídky skončila – rádi Vás opět uvidíme' }]);
    // the pictures were uploaded, once each
    const uploads = mock.post.mock.calls.filter((c) => c[0] === `${U}/assets`);
    expect(uploads.length).toBeGreaterThan(3);
    expect(new Set(uploads.map((c) => JSON.stringify(c[1]))).size).toBe(uploads.length);
    expect(await screen.findByText('Nastavení uloženo.')).toBeInTheDocument();
  });

  it('a server that has no designed e-mail yet starts from the fresh designs and needs a save to adopt them', async () => {
    serve(TEMPLATES);
    renderPage();
    await waitReady();
    expect(saveButton()).toBeEnabled();
    await userEvent.click(saveButton());
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(3));
    const items = templatesPut();
    expect(items).toHaveLength(4);
    for (const item of items) {
      expect(String(item.html)).toContain('{{odkaz.odhlasit}}');
      expect(String(item.html)).toContain('{{klient.osloveni}}');
      expect(String(item.html)).not.toContain('data:');
      expect(String(item.designJson)).not.toContain('data:');
      expect(String(item.subject)).not.toMatch(/<|&nbsp;/);
    }
    expect(items[3]!.subject).toBe('Proběhla už Vaše sportovní prohlídka?');
  });

  it('draws the e-mails again when the days of the reminders change (the plan has a cell for each)', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: 'Přidat připomínku' }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(mock.put).toHaveBeenCalledTimes(3));
    expect((templatesPut()[0]!.plan as Array<{ offsetDays: number }>).map((p) => p.offsetDays)).toEqual([-30, -7, 14]);
  });

  it('sends the unsaved design as a test, with its html and plan', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: 'Kontrola' }));
    await userEvent.click(screen.getByRole('button', { name: 'Poslat zkušební e-mail' }));
    await waitFor(() => expect(mock.post).toHaveBeenCalledWith(`${U}/steps/test-send`, expect.objectContaining({
      kind: 'check', subject: 'Proběhla už Vaše sportovní prohlídka?', plan: [], html: expect.stringContaining('{{odkaz.odhlasit}}'),
      step: expect.objectContaining({ id: null }),
    })));
    expect(await screen.findByText('Zkušební e-mail odeslán na zz.test@example.invalid.')).toBeInTheDocument();
    const sent = mock.post.mock.calls.find((c) => c[0] === `${U}/steps/test-send`)![1] as { html: string };
    expect(sent.html).not.toContain('data:');
  });

  it('puts one kind back to its original after a confirmation, the others stay', async () => {
    renderPage();
    await waitReady();
    await userEvent.click(screen.getByRole('button', { name: /Předmět a náhled v e-mailové schránce/ }));
    const subject = screen.getByRole('textbox', { name: 'Předmět e-mailu' });
    subject.innerHTML = 'Něco jiného';
    fireEvent.input(subject);
    expect(saveButton()).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Vrátit původní' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Vrátit původní' }));
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it('shows a missing clinic phone and lets an administrator fill it on the spot', async () => {
    localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage', 'settings.clinic.manage']));
    clinic.mockResolvedValue({ name: 'ZZ test klinika', email: 'zz@example.invalid', phone: '', address: '', bookingEnabled: true });
    mock.put.mockImplementation(() => Promise.resolve({ data: {} }));
    renderPage();
    await waitReady();
    const list = await screen.findByTestId('clinic-data-missing');
    await userEvent.click(within(list).getByRole('button', { name: /Telefon ordinace není nastavený/ }));
    const fill = await screen.findByRole('dialog', { name: 'Doplnit údaje ordinace' });
    await userEvent.type(within(fill).getByLabelText('Telefon ordinace'), '+420 111 222 333');
    await userEvent.click(within(fill).getByRole('button', { name: 'Uložit' }));
    await waitFor(() => expect(mock.put).toHaveBeenCalledWith('/api/settings/bulk', { 'pub.contactPhone': '+420 111 222 333' }));
  });

  it('says that the clinic has no name, makes none up and says that sending waits', async () => {
    localStorage.setItem('permissions', JSON.stringify(['patients.view', 'communication.manage', 'settings.clinic.manage']));
    clinic.mockResolvedValue({ name: '', email: 'zz@example.invalid', phone: '+420 111 222 333', address: '', bookingEnabled: true });
    mock.put.mockImplementation(() => Promise.resolve({ data: {} }));
    renderPage();
    await waitReady();
    expect(await screen.findByTestId('validity-no-name')).toHaveTextContent('klientům se žádný e-mail neodešle');
    expect(await screen.findByTestId('inbox-line')).toHaveTextContent('[Název ordinace není nastavený]');
    const list = await screen.findByTestId('clinic-data-missing');
    expect(within(list).getByRole('button', { name: /Název ordinace není nastavený/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTitle('Náhled e-mailu').getAttribute('srcdoc')).toContain('[Název ordinace není nastavený]'));
    expect(screen.getByTitle('Náhled e-mailu').getAttribute('srcdoc')).not.toContain('SportMedical Diagnostics');
  });

  it('lists a missing clinic phone without a fill button for staff who may not change Údaje ordinace', async () => {
    clinic.mockResolvedValue({ name: 'ZZ test klinika', email: 'zz@example.invalid', phone: '', address: '', bookingEnabled: true });
    renderPage();
    await waitReady();
    const list = await screen.findByTestId('clinic-data-missing');
    expect(list).toHaveTextContent('Telefon ordinace není nastavený');
    expect(list).toHaveTextContent('majitel nebo správce');
    expect(within(list).queryByRole('button')).toBeNull();
  });
});
