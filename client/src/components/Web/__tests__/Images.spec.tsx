import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { FaviconImage } from '../SourceHovercard';
import SourceImage from '../SourceImage';

jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
jest.mock('~/utils', () => ({ cn: (...parts: string[]) => parts.filter(Boolean).join(' ') }));

it('replaces a blocked favicon with a named Globe and retries a changed domain', () => {
  const { container, rerender } = render(<FaviconImage domain="example.com" className="h-5 w-5" />);
  fireEvent.error(screen.getByRole('img', { name: 'example.com' }));
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByRole('img', { name: 'example.com' })).toHaveClass(
    'lucide-globe',
    'h-5',
    'w-5',
  );
  rerender(<FaviconImage domain="new.example" />);
  expect(container.querySelector('img')).toHaveAttribute('alt', 'new.example');
});

it('removes failed thumbnails and their container, and retries a changed URL', () => {
  const props = { alt: 'Evidence', className: 'size-full', containerClassName: 'size-24' };
  const { container, rerender } = render(
    <SourceImage {...props} src="https://example.com/blocked.jpg">
      <span>{'Caption'}</span>
    </SourceImage>,
  );
  fireEvent.error(screen.getByRole('img', { name: 'Evidence' }));
  expect(container).toBeEmptyDOMElement();
  rerender(<SourceImage {...props} src="/local.jpg" />);
  expect(screen.getByRole('img', { name: 'Evidence' })).toHaveAttribute('src', '/local.jpg');
});
