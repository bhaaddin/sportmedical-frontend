import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, notFound, OVERVIEW, ROW, DETAIL, SETTINGS, STEPS, PLAN, IMPORT_TRIAL } from '../pages/validity/testSupport';

vi.mock('./client', async () => (await import('../pages/validity/testSupport')).mockedClientModule());

import { validityApi } from './validity';

beforeEach(() => { mock.get.mockReset(); mock.post.mockReset(); mock.put.mockReset(); });

describe('validityApi', () => {
  it('reads the overview, with or without the envelope', async () => {
    mock.get.mockResolvedValueOnce({ data: OVERVIEW });
    expect((await validityApi.overview()).waiting).toBe(5);
    mock.get.mockResolvedValueOnce({ data: { success: true, data: OVERVIEW } });
    expect((await validityApi.overview()).total).toBe(12);
  });

  it('fills a missing count with 0 and a missing last import with null', async () => {
    mock.get.mockResolvedValueOnce({ data: { total: 1 } });
    const o = await validityApi.overview();
    expect(o).toMatchObject({ total: 1, waiting: 0, enabled: false, lastImportAtUtc: null });
  });

  it('sends the filter, the search and the page; an empty search is left out', async () => {
    mock.get.mockResolvedValue({ data: { items: [ROW], total: 1 } });
    await validityApi.clients({ status: 'sent', q: '', page: 2, pageSize: 50 });
    expect(mock.get).toHaveBeenCalledWith('/api/v1/validity/clients', { params: { status: 'sent', q: undefined, page: 2, pageSize: 50 } });
    const page = await validityApi.clients({ status: 'all', q: 'zz', page: 1, pageSize: 50 });
    expect(page.items[0]?.fullName).toBe('ZZ test Klient');
    expect(page.items[0]?.nextStep).toEqual({ offsetDays: -7, date: '2026-12-17' });
  });

  it('reads one client with its history and posts a status change', async () => {
    mock.get.mockResolvedValue({ data: DETAIL });
    expect((await validityApi.client('c1')).history).toHaveLength(2);
    mock.post.mockResolvedValue({ data: ROW });
    await validityApi.setStatus('c1', { status: 'examined', examDate: '2026-12-24' });
    expect(mock.post).toHaveBeenCalledWith('/api/v1/validity/clients/c1/status', { status: 'examined', examDate: '2026-12-24' });
  });

  it('uploads the file as multipart with dryRun in the query', async () => {
    mock.post.mockResolvedValue({ data: IMPORT_TRIAL });
    const file = new File(['x'], 'zz.xlsx');
    const result = await validityApi.importFile(file, true);
    const [url, form, config] = mock.post.mock.calls[0] as [string, FormData, { params: { dryRun: boolean }; headers: Record<string, string> }];
    expect(url).toBe('/api/v1/validity/import');
    expect(form.get('file')).toBe(file);
    expect(config.params).toEqual({ dryRun: true });
    expect(config.headers['Content-Type']).toBe('multipart/form-data');
    expect(result.errors[0]).toEqual({ row: 7, reason: 'Chybí datum prohlídky' });
  });

  it('parses the plan, settings and steps', async () => {
    mock.get.mockResolvedValueOnce({ data: PLAN });
    expect((await validityApi.plan(30)).byStep).toHaveLength(2);
    mock.get.mockResolvedValueOnce({ data: SETTINGS });
    expect((await validityApi.settings()).look.brandColor).toBe('#445566');
    mock.get.mockResolvedValueOnce({ data: STEPS });
    const steps = await validityApi.steps();
    expect(steps.items[0]?.id).toBe('s1');
    expect(steps.placeholders[0]?.key).toBe('klient.osloveni');
  });

  it('puts the steps wrapped in items, and previews with the unsaved look', async () => {
    mock.put.mockResolvedValue({ data: STEPS });
    await validityApi.saveSteps(STEPS.items);
    expect(mock.put).toHaveBeenCalledWith('/api/v1/validity/steps', { items: STEPS.items });
    mock.post.mockResolvedValue({ data: { subject: 's', html: '<p>x</p>' } });
    expect((await validityApi.preview(STEPS.items[0]!, SETTINGS.look)).html).toBe('<p>x</p>');
    expect(mock.post).toHaveBeenCalledWith('/api/v1/validity/preview', { step: STEPS.items[0], look: SETTINGS.look });
  });

  it('turns a 404 into a typed not-found error and a bad body into a server error', async () => {
    mock.get.mockRejectedValueOnce(notFound());
    await expect(validityApi.overview()).rejects.toMatchObject({ kind: 'notFound' });
    mock.get.mockResolvedValueOnce({ data: { items: 'nope' } });
    await expect(validityApi.clients({ status: 'all', q: '', page: 1, pageSize: 50 })).rejects.toMatchObject({ kind: 'server' });
  });
});
