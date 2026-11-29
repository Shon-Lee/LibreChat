import { isFacebookUrl, isValidWebsite, normalizeWebsite } from '../pages/StartPage';

describe('strategy start helpers', () => {
  it('normalizes bare domains and accepts social links', () => {
    expect(normalizeWebsite('tencongty.vn')).toBe('https://tencongty.vn');
    expect(isFacebookUrl('https://facebook.com/tencongty')).toBe(true);
    expect(isValidWebsite('facebook.com/tencongty')).toBe(true);
  });

  it('rejects malformed links', () => {
    expect(isValidWebsite('not a url')).toBe(false);
    expect(isValidWebsite('https://localhost')).toBe(false);
  });
});
