import { describe, expect, it } from 'vitest';
import { nameFromFile, parseLogos } from './brandLogos';

describe('brand logo library', () => {
  it('reads a stored list', () => {
    const raw = JSON.stringify([{ id: 'a', name: 'Horizontální · béžové', url: 'https://api.example.cz/api/public/validity/assets/abc.png' }]);
    expect(parseLogos(raw)).toEqual([{ id: 'a', name: 'Horizontální · béžové', url: 'https://api.example.cz/api/public/validity/assets/abc.png' }]);
  });
  it('treats a missing, empty or broken value as an empty library', () => {
    expect(parseLogos(undefined)).toEqual([]);
    expect(parseLogos('')).toEqual([]);
    expect(parseLogos('{not json')).toEqual([]);
    expect(parseLogos(JSON.stringify([{ id: 'a', name: 'x', url: 'not a url' }]))).toEqual([]);
  });
  it('makes a readable name from a file name', () => {
    expect(nameFromFile('logo_horizontal-bezove.png')).toBe('logo horizontal bezove');
    expect(nameFromFile('.png')).toBe('Logo');
  });
});
