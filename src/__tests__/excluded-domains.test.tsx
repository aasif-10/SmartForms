import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ExcludedDomains } from '../popup/components/ExcludedDomains';
import { isExcludedDomain, normalizeExcludedDomains } from '../shared/utils/excluded-domains';

afterEach(cleanup);

it('normalizes saved hostnames, handles IDNs and ignores invalid entries', () => {
  expect(normalizeExcludedDomains([
    ' ExAmPlE.CoM. ', 'example.com', 'bücher.example', '*.sample.test', 'https://example.com/path', 123,
  ])).toEqual(['example.com', 'xn--bcher-kva.example']);
});

it('matches exact hostnames and subdomains at a label boundary', () => {
  expect(isExcludedDomain('EXAMPLE.com.', ['example.com'])).toBe(true);
  expect(isExcludedDomain('secure.example.com', ['example.com'])).toBe(true);
  expect(isExcludedDomain('notexample.com', ['example.com'])).toBe(false);
  expect(isExcludedDomain('example.com.other.test', ['example.com'])).toBe(false);
  expect(isExcludedDomain('another.test', [])).toBe(false);
});

it('adds normalized domains, rejects duplicates, and removes entries', async () => {
  const onSave = vi.fn(async () => true);
  const { rerender } = render(<ExcludedDomains domains={['example.com']} onSave={onSave} />);
  const input = screen.getByRole('textbox', { name: 'Website hostname' });
  const add = screen.getByRole('button', { name: 'Add hostname' });

  fireEvent.change(input, { target: { value: 'EXAMPLE.COM.' } });
  fireEvent.click(add);
  expect(screen.getByRole('status').textContent).toContain('already paused');
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.change(input, { target: { value: 'https://bank.example' } });
  fireEvent.click(add);
  expect(screen.getByRole('status').textContent).toContain('Enter a hostname');
  expect(onSave).not.toHaveBeenCalled();

  fireEvent.change(input, { target: { value: ' Bank.EXAMPLE ' } });
  fireEvent.click(add);
  await waitFor(() => expect((input as HTMLInputElement).value).toBe(''));
  expect(onSave).toHaveBeenLastCalledWith(['example.com', 'bank.example']);

  rerender(<ExcludedDomains domains={['example.com', 'bank.example']} onSave={onSave} />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove example.com' }));
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith(['bank.example']));
});

it('reports a failed save without clearing the hostname input', async () => {
  render(<ExcludedDomains domains={[]} onSave={async () => false} />);
  const input = screen.getByRole('textbox', { name: 'Website hostname' }) as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add hostname' }));
  expect((await screen.findByRole('status')).textContent).toContain('Could not save');
  expect(input.value).toBe('example.com');
});
