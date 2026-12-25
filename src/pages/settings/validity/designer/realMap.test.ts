import { afterEach, describe, expect, it, vi } from 'vitest';
import { ensureMap, lonLatToPixel, mapBaseFor, mapStateFor, normAddress, resetMap, TILE_ZOOM } from './realMap';

afterEach(() => {
  resetMap();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('the real map of the clinic', () => {
  it('spells an address one way', () => {
    expect(normAddress('  Ulice  12,\n Praha 4 ')).toBe('Ulice 12, Praha 4');
  });

  it('puts a place on the web map grid', () => {
    expect(lonLatToPixel(0, 0, 0)).toEqual({ x: 128, y: 128 });
    const prague = lonLatToPixel(14.4213, 50.0811, TILE_ZOOM);
    expect(Math.floor(prague.x / 256)).toBe(35393);
    expect(Math.floor(prague.y / 256)).toBe(22203);
  });

  it('has nothing to draw without an address, and asks nobody', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(mapStateFor('  ')).toEqual({ state: 'noAddress' });
    await expect(ensureMap('')).resolves.toEqual({ state: 'noAddress' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('says when the address is not on the map, and keeps that answer', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })));
    vi.stubGlobal('fetch', fetchSpy);
    await expect(ensureMap('Nikde 1, Xyz')).resolves.toEqual({ state: 'notFound', address: 'Nikde 1, Xyz' });
    expect(mapStateFor('Nikde 1, Xyz').state).toBe('notFound');
    expect(mapBaseFor('Nikde 1, Xyz')).toBeNull();
    await ensureMap('Nikde 1, Xyz');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('gives the reason in words when the map service refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 429 }))));
    const state = await ensureMap('Ulice 1, Praha');
    expect(state.state).toBe('failed');
    expect(state.state === 'failed' ? state.reason : '').toMatch(/\S/);
    expect(mapStateFor('Ulice 1, Praha').state).toBe('failed');
  });

  it('asks again on retry after a failure', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response('', { status: 500 })));
    vi.stubGlobal('fetch', fetchSpy);
    await ensureMap('Ulice 1, Praha');
    await ensureMap('Ulice 1, Praha');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await ensureMap('Ulice 1, Praha', true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
