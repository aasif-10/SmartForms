/**
 * SmartForm Saver — Import/Export component tests
 *
 * Covers the merge/replace strategy selector and the confirmation that a
 * destructive replace import needs before it changes any data (#29).
 */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImportExport } from '../popup/components/ImportExport';
import { EXPORT_VERSION } from '../shared/types';
import type { ExportData } from '../shared/types';

const backup: ExportData = {
  version: EXPORT_VERSION,
  exportedAt: 1,
  values: [{ field: 'email', value: 'backup@example.com' }],
};

const replaced = { imported: 1, skipped: 0 };

function setup(overrides: Partial<React.ComponentProps<typeof ImportExport>> = {}) {
  const onExport = overrides.onExport ?? vi.fn().mockResolvedValue(backup);
  const onImport = overrides.onImport ?? vi.fn().mockResolvedValue(replaced);
  const onClearAll = overrides.onClearAll ?? vi.fn().mockResolvedValue(true);
  const utils = render(<ImportExport onExport={onExport} onImport={onImport} onClearAll={onClearAll} />);
  const input = utils.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...utils, input, onExport, onImport, onClearAll };
}

function chooseFile(input: HTMLInputElement, text: string = JSON.stringify(backup)) {
  const file = { name: 'backup.json', text: async () => text } as unknown as File;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

afterEach(cleanup);

describe('ImportExport strategy', () => {
  it('starts on merge and imports with merge without asking', async () => {
    const { input, onImport } = setup();

    expect((screen.getByRole('radio', { name: /Merge with existing data/ }) as HTMLInputElement).checked).toBe(true);

    chooseFile(input);

    await waitFor(() => expect(onImport).toHaveBeenCalledWith(backup, 'merge'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks for confirmation before a replace import and does not import on its own', async () => {
    const { input, onImport } = setup();

    fireEvent.click(screen.getByRole('radio', { name: /Replace all existing data/ }));
    chooseFile(input);

    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(onImport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Replace all data' }));

    await waitFor(() => expect(onImport).toHaveBeenCalledWith(backup, 'replace'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not import or delete anything when the replace confirmation is cancelled', async () => {
    const { input, onImport } = setup();

    fireEvent.click(screen.getByRole('radio', { name: /Replace all existing data/ }));
    chooseFile(input);
    expect(await screen.findByRole('dialog')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onImport).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/cancelled/i);
  });

  it('keeps the replace choice after a cancel and confirms the next file', async () => {
    const { input, onImport } = setup();

    fireEvent.click(screen.getByRole('radio', { name: /Replace all existing data/ }));
    chooseFile(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    chooseFile(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Replace all data' }));

    await waitFor(() => expect(onImport).toHaveBeenCalledWith(backup, 'replace'));
  });

  it('uses merge again after the user switches back', async () => {
    const { input, onImport } = setup();

    fireEvent.click(screen.getByRole('radio', { name: /Replace all existing data/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Merge with existing data/ }));
    chooseFile(input);

    await waitFor(() => expect(onImport).toHaveBeenCalledWith(backup, 'merge'));
    expect(onImport).toHaveBeenCalledTimes(1);
  });

  it('does not ask for confirmation when the file is not a backup', async () => {
    const { input, onImport } = setup();

    fireEvent.click(screen.getByRole('radio', { name: /Replace all existing data/ }));
    chooseFile(input, JSON.stringify({ hello: 'world' }));

    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/invalid backup file/i));
    expect(onImport).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reports a rejected import as an error and stays usable', async () => {
    const onImport = vi.fn().mockRejectedValue(new Error('Import failed'));
    const { input } = setup({ onImport });

    chooseFile(input);

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toMatch(/import failed\. no data was changed/i),
    );
  });

  it('still exports the saved values', async () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:backup');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });

    const { onExport } = setup();

    fireEvent.click(screen.getByRole('button', { name: /Export data/ }));

    await waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
    expect((await screen.findByRole('alert')).textContent).toContain('Exported 1 saved values');
  });
});
