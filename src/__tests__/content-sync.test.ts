import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared/types';
import type { ExtensionMessage, ExtensionSettings, FieldOverride, SavedValue } from '../shared/types';

type ChangeListener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
const listeners = new Set<ChangeListener>();
const values = {
  email: { id: 'email', field: 'email', value: 'fixture@example.test' },
  phone: { id: 'phone', field: 'phone', value: '555-0101' },
};

const get = vi.fn(async () => ({ sf_settings: { ...DEFAULT_SETTINGS }, sf_mappings: [] as FieldOverride[] }));
const sendMessage = vi.fn((message: ExtensionMessage, reply: (result: object) => void) => {
  const field = (message.payload as { field?: keyof typeof values } | undefined)?.field;
  reply({ success: true, data: field && values[field] ? [values[field]] : [] });
});

function change(changes: Record<string, chrome.storage.StorageChange>, area = 'local') {
  for (const listener of listeners) listener(changes, area);
}

function settings(updates: Partial<ExtensionSettings>) {
  change({ sf_settings: { newValue: { ...DEFAULT_SETTINGS, ...updates } } });
}

function input() {
  return document.querySelector<HTMLInputElement>('#email')!;
}

function overlays(selector: string) {
  return document.querySelector('#smartform-saver-shadow-host')?.shadowRoot?.querySelectorAll(selector) ?? [];
}

async function boot() {
  await import('../content/content');
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await vi.advanceTimersByTimeAsync(300);
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('CSS', { escape: (fixtureId: string) => fixtureId });
  vi.stubGlobal('chrome', {
    runtime: { sendMessage },
    storage: {
      local: { get },
      onChanged: {
        addListener: (listener: ChangeListener) => listeners.add(listener),
        removeListener: (listener: ChangeListener) => listeners.delete(listener),
      },
    },
  });
  document.body.innerHTML = '<form><label for="email">Email</label><input type="email" id="email" style="position: fixed" /><input type="text" name="a" /><input type="text" name="b" /></form>';
});

afterEach(() => {
  window.dispatchEvent(new Event('unload'));
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('settings and mapping live sync in an open page', () => {
  it('updates mappings, removes stale suggestions, and reuses one shadow host after re-enabling', async () => {
    input().focus();
    await boot();
    expect(overlays('.sf-suggestion')).toHaveLength(1);
    expect(overlays('.sf-suggestion')[0].textContent).toContain(values.email.value);

    change({ sf_mappings: { newValue: [{
      id: 'map', pattern: 'email', semanticField: 'phone', createdAt: 0,
    }] } });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlays('.sf-suggestion')).toHaveLength(1);
    expect(overlays('.sf-suggestion')[0].textContent).toContain(values.phone.value);

    change({ sf_mappings: { newValue: [] } });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlays('.sf-suggestion')[0].textContent).toContain(values.email.value);

    settings({ showAutofillSuggestions: false });
    expect(overlays('.sf-suggestion')).toHaveLength(0);
    settings({ enabled: false });
    settings({});
    await vi.advanceTimersByTimeAsync(0);
    expect(overlays('.sf-suggestion')).toHaveLength(1);
    expect(document.querySelectorAll('#smartform-saver-shadow-host')).toHaveLength(1);
    expect(input().value).toBe('');
  });

  it('pauses and resumes this tab when its hostname is excluded and restored', async () => {
    input().focus();
    await boot();
    expect(overlays('.sf-suggestion')).toHaveLength(1);

    settings({ excludedDomains: [window.location.hostname] });
    expect(document.querySelector('#smartform-saver-shadow-host')).toBeNull();

    settings({ excludedDomains: ['different.example'] });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlays('.sf-suggestion')).toHaveLength(1);
    expect(document.querySelectorAll('#smartform-saver-shadow-host')).toHaveLength(1);
  });

  it('cancels pending save work and attaches a single prompt when saving is turned back on', async () => {
    await boot();
    let complete: (response: object) => void = () => {};
    sendMessage.mockImplementationOnce((_message, reply) => { complete = reply; });
    input().value = 'new@example.test';
    input().dispatchEvent(new Event('change'));
    await vi.advanceTimersByTimeAsync(500);
    settings({ askBeforeSaving: false });
    complete({ success: true, data: [] as SavedValue[] });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlays('.sf-save-dialog')).toHaveLength(0);

    settings({});
    await vi.advanceTimersByTimeAsync(0);
    sendMessage.mockClear();
    input().dispatchEvent(new Event('change'));
    await vi.advanceTimersByTimeAsync(500);
    expect(overlays('.sf-save-dialog')).toHaveLength(1);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    settings({ askBeforeSaving: false });
    expect(overlays('.sf-save-dialog')).toHaveLength(0);
  });

  it('ignores nonlocal storage changes and applies a new log level without reprocessing fields', async () => {
    await boot();
    const { logger } = await import('../shared/utils/logger');
    const setLevel = vi.spyOn(logger, 'setLevel');
    sendMessage.mockClear();
    change({ sf_settings: { newValue: { enabled: false } } }, 'sync');
    settings({ logLevel: 'debug', autoFillHighConfidence: false });
    expect(setLevel).toHaveBeenCalledOnce();
    expect(setLevel).toHaveBeenCalledWith('debug');
    expect(sendMessage).not.toHaveBeenCalled();
    setLevel.mockRestore();
  });

  it('does not attach in-flight autofill results after the extension is disabled', async () => {
    let complete: (response: object) => void = () => {};
    sendMessage.mockImplementationOnce((_message, reply) => { complete = reply; });
    input().focus();
    await boot();
    settings({ enabled: false });
    complete({ success: true, data: [values.email] });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlays('.sf-suggestion')).toHaveLength(0);
    expect(document.querySelector('#smartform-saver-shadow-host')).toBeNull();
  });
});
