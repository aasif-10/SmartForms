import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared/types';
import type { ExtensionMessage } from '../shared/types';

const { detectFields, startObserving } = vi.hoisted(() => ({
  detectFields: vi.fn(() => []),
  startObserving: vi.fn(),
}));
vi.mock('../content/field-detector', () => ({ detectFields, isFormPage: vi.fn(() => true) }));
vi.mock('../content/observer', () => ({ startObserving, stopObserving: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  window.dispatchEvent(new Event('unload'));
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function start(excludedDomains: string[]) {
  const sendMessage = vi.fn((message: ExtensionMessage, reply: (result: object) => void) => {
    reply({
      success: true,
      data: message.type === 'GET_SETTINGS' ? { ...DEFAULT_SETTINGS, excludedDomains } : [],
    });
  });
  vi.stubGlobal('chrome', { runtime: { sendMessage, onMessage: { addListener: vi.fn() } } });
  await import('../content/content');
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await vi.advanceTimersByTimeAsync(300);
  return sendMessage;
}

it('does not load mappings or process fields on a paused hostname', async () => {
  const send = await start([window.location.hostname]);
  expect(send.mock.calls.map(([message]) => message.type)).toEqual(['GET_SETTINGS']);
  expect(detectFields).not.toHaveBeenCalled();
  expect(startObserving).not.toHaveBeenCalled();
});

it('continues form detection outside the paused domains', async () => {
  const send = await start(['different.example']);
  expect(send.mock.calls.map(([message]) => message.type)).toEqual(['GET_SETTINGS', 'GET_CUSTOM_MAPPINGS']);
  expect(detectFields).toHaveBeenCalledOnce();
  expect(startObserving).toHaveBeenCalledOnce();
});
