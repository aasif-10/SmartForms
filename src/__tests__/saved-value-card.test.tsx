import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SavedValue } from '../shared/types';
import { SavedValueCard } from '../popup/components/SavedValueCard';

const savedValue: SavedValue = {
  id: 'saved-value-1',
  field: 'full_name',
  value: 'Ada Lovelace',
  createdAt: 1,
  updatedAt: 1,
  usageCount: 0,
};

const originalClipboard = navigator.clipboard;

afterEach(() => {
  cleanup();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: originalClipboard,
  });
  vi.restoreAllMocks();
});

const renderCard = () =>
  render(
    <SavedValueCard
      value={savedValue}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
    />,
  );

it('shows success feedback only after the clipboard write succeeds', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });

  renderCard();
  fireEvent.click(screen.getByRole('button', { name: 'Copy Full Name' }));

  expect(writeText).toHaveBeenCalledWith('Ada Lovelace');
  await screen.findByText('Copied!');
  expect(screen.getByRole('status').textContent).toContain('Copied!');
});

it('shows accessible failure feedback when the clipboard write rejects', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('Clipboard access denied'));
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });

  renderCard();
  fireEvent.click(screen.getByRole('button', { name: 'Copy Full Name' }));

  await screen.findByText('Unable to copy. Please try again.');
  const status = screen.getByRole('status');
  expect(status.getAttribute('aria-live')).toBe('polite');
  expect(status.textContent).toContain('Unable to copy. Please try again.');
  expect(status.textContent).not.toContain('Copied!');
});
