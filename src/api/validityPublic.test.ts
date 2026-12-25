import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('axios', async (orig) => {
  const real = await orig<typeof import('axios')>();
  return { ...real, default: { ...real.default, create: () => http, isAxiosError: real.isAxiosError } };
});

import { answerReminder, readReminder, ReminderLinkUnknownError } from './validityPublic';

const status = (code: number) => new AxiosError('x', 'ERR', undefined, undefined, { status: code, data: {} } as never);

beforeEach(() => { http.get.mockReset(); http.post.mockReset(); });

describe('validityPublic', () => {
  it('reads the reminder for a token (encoded in the path) and fills the gaps', async () => {
    http.get.mockResolvedValue({ data: { success: true, data: { firstName: 'ZZ', clinicName: 'Klinika', bookingUrl: 'https://x.invalid/objednat' } } });
    const reminder = await readReminder('a/b');
    expect(http.get).toHaveBeenCalledWith('/api/public/validity/a%2Fb');
    expect(reminder).toMatchObject({ firstName: 'ZZ', clinicPhone: null, status: 'active' });
  });

  it('posts the answer to the answer endpoint', async () => {
    http.post.mockResolvedValue({ data: { status: 'booked' } });
    expect(await answerReminder('tok', 'booked')).toBe('booked');
    expect(http.post).toHaveBeenCalledWith('/api/public/validity/tok/answer', { answer: 'booked' });
  });

  it('v2: sends where and date only when given, and reads the gender for word forms', async () => {
    http.post.mockResolvedValue({ data: { status: 'bookedElsewhere' } });
    await answerReminder('tok', 'booked', { where: 'elsewhere', date: '2027-01-15' });
    expect(http.post).toHaveBeenLastCalledWith('/api/public/validity/tok/answer', { answer: 'booked', where: 'elsewhere', date: '2027-01-15' });
    await answerReminder('tok', 'booked', { where: 'here' });
    expect(http.post).toHaveBeenLastCalledWith('/api/public/validity/tok/answer', { answer: 'booked', where: 'here' });
    http.get.mockResolvedValue({ data: { firstName: 'ZZ', gender: 'F' } });
    expect((await readReminder('t')).gender).toBe('F');
    http.get.mockResolvedValue({ data: { firstName: 'ZZ', gender: 'X' } });
    expect((await readReminder('t')).gender).toBeNull();
  });

  it('knows an unknown link and keeps every other failure plain', async () => {
    http.get.mockRejectedValueOnce(status(404));
    await expect(readReminder('x')).rejects.toBeInstanceOf(ReminderLinkUnknownError);
    http.post.mockRejectedValueOnce(status(500));
    await expect(answerReminder('x', 'unsubscribe')).rejects.not.toBeInstanceOf(ReminderLinkUnknownError);
  });
});
