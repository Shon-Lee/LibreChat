import { scrollBehavior } from '../hooks';

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }));
}

describe('programmatic scrolling follows the reduced-motion setting', () => {
  const original = window.matchMedia;

  afterEach(() => {
    window.matchMedia = original;
  });

  it('jumps instantly when the system asks for less motion', () => {
    mockReducedMotion(true);
    expect(scrollBehavior()).toBe('auto');
  });

  it('scrolls smoothly otherwise', () => {
    mockReducedMotion(false);
    expect(scrollBehavior()).toBe('smooth');
  });
});
