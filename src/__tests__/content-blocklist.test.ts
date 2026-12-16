import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared/types';

const { detectFields, startObserving } = vi.hoisted(() => ({
  detectFields: vi.fn(() => []),
  startObserving: vi.fn(),
}));
vi.mock('../content/field-detector', () => ({ detectFields }));
vi.mock('../content/page-heuristic', () => ({ shouldRunOnPage: () => true }));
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
  const get = vi.fn(async () => ({ sf_settings: { ...DEFAULT_SETTINGS, excludedDomains }, sf_mappings: [] }));
  vi.stubGlobal('chrome', { storage: {
    local: { get },
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  } });
  await import('../content/content');
  document.dispatchEvent(new Event('DOMContentLoaded'));
  await vi.advanceTimersByTimeAsync(300);
}

it('does not observe or process fields on a paused hostname', async () => {
  await start([window.location.hostname]);
  expect(detectFields).not.toHaveBeenCalled();
  expect(startObserving).not.toHaveBeenCalled();
});

it('continues form detection outside the paused domains', async () => {
  await start(['different.example']);
  expect(detectFields).toHaveBeenCalledOnce();
  expect(startObserving).toHaveBeenCalledOnce();
});
