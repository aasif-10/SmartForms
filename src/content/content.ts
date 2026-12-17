/** Keep existing and dynamically added form fields aligned with extension storage. */

import type { ExtensionSettings, FieldOverride, ExtensionMessage, ExtensionResponse } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';
import { KEYS as STORAGE_KEYS } from '../shared/storage/chrome-storage';
import { isExcludedDomain } from '../shared/utils/excluded-domains';
import { logger } from '../shared/utils/logger';
import { detectFields } from './field-detector';
import { startObserving, stopObserving } from './observer';
import { shouldRunOnPage } from './page-heuristic';
import { cleanupField, processFieldForAutofill, fillEntireForm } from './autofill';
import { attachSavePrompt, detachSavePrompt } from './save-prompt';
import { destroyShadowContainer } from './ui/shadow-container';

const hostname = window.location.hostname;
const fields = new Map<HTMLElement, AbortController>();
const changedDuringLoad = new Set<string>();
let customMappings: FieldOverride[] = [];
let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
let initialized = false;
let disposed = false;

function detachField(field: HTMLElement, controller: AbortController): void {
  controller.abort();
  cleanupField(field);
  detachSavePrompt(field);
  fields.delete(field);
}

function processFields(added: HTMLElement[]): void {
  if (
    disposed ||
    !settings.enabled ||
    isExcludedDomain(hostname, settings.excludedDomains)
  ) {
    return;
  }

  for (const [field, controller] of fields) {
    if (!field.isConnected) detachField(field, controller);
  }

  for (const field of added) {
    if (!field.isConnected || fields.has(field)) continue;

    const controller = new AbortController();
    fields.set(field, controller);

    if (settings.askBeforeSaving) {
      attachSavePrompt(field, customMappings, hostname, settings.activeProfileId);
    }

    if (settings.showAutofillSuggestions) {
      void processFieldForAutofill(
        field,
        customMappings,
        hostname,
        controller.signal,
        settings.activeProfileId,
      ).catch(error => {
        if (!controller.signal.aborted) logger.error('Error processing field', error);
      });
    }
  }
}

function cleanup(): void {
  stopObserving();
  for (const [field, controller] of fields) detachField(field, controller);
  destroyShadowContainer();
}

function refreshFields(): void {
  cleanup();
  if (
    !document.body ||
    !settings.enabled ||
    isExcludedDomain(hostname, settings.excludedDomains) ||
    (!settings.showAutofillSuggestions && !settings.askBeforeSaving)
  ) return;

  // Page-level heuristic: only activate on real forms. Skipping here means
  // the MutationObserver is never attached on search pages, chat apps, etc.
  if (!shouldRunOnPage()) {
    logger.debug('Page does not look like a data-collection form; skipping');
    return;
  }

  startObserving(processFields);
  processFields(detectFields());
}

function notifySubframeLifecycle(type: 'REGISTER_FRAME' | 'UNREGISTER_FRAME'): void {
  if (window.self === window.top) return;
  try {
    chrome.runtime?.sendMessage?.({ type }, () => {
      void chrome.runtime?.lastError;
    });
  } catch {
    // Extension context may be invalidated during unload
  }
}

function applyConfiguration(changes: Record<string, chrome.storage.StorageChange>, area: string): void {
  if (area !== 'local' || disposed) return;
  const settingsChange = changes[STORAGE_KEYS.SETTINGS];
  const mappingsChange = changes[STORAGE_KEYS.MAPPINGS];
  if (!settingsChange && !mappingsChange) return;

  const previous = settings;
  if (settingsChange) {
    if (!initialized) changedDuringLoad.add(STORAGE_KEYS.SETTINGS);
    settings = { ...DEFAULT_SETTINGS, ...settingsChange.newValue as Partial<ExtensionSettings> | undefined };
    logger.setLevel(settings.logLevel);
  }
  if (mappingsChange) {
    if (!initialized) changedDuringLoad.add(STORAGE_KEYS.MAPPINGS);
    customMappings = (mappingsChange.newValue as FieldOverride[] | undefined) ?? [];
  }
  if (initialized && (
    mappingsChange ||
    previous.enabled !== settings.enabled ||
    previous.activeProfileId !== settings.activeProfileId ||
    isExcludedDomain(hostname, previous.excludedDomains) !== isExcludedDomain(hostname, settings.excludedDomains) ||
    previous.showAutofillSuggestions !== settings.showAutofillSuggestions ||
    previous.askBeforeSaving !== settings.askBeforeSaving
  )) {
    refreshFields();
  }
}

chrome.runtime?.onMessage?.addListener?.(
  (
    message: ExtensionMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: ExtensionResponse) => void,
  ): boolean => {
    if (message.type !== 'FILL_FORM') return false;

    void (async () => {
      try {
        if (
          !settings.enabled ||
          isExcludedDomain(hostname, settings.excludedDomains)
        ) {
          sendResponse({
            success: false,
            error: 'Autofill is disabled on this page.',
          });
          return;
        }

        const count = await fillEntireForm(
          customMappings,
          hostname,
          settings.autoFillThreshold,
          settings.activeProfileId,
        );

        sendResponse({ success: true, data: { count } });
      } catch (error) {
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : 'Failed to fill form.',
        });
      }
    })();

    return true;
  },
);
async function initialize(): Promise<void> {
  try {
    const stored = await chrome.storage.local.get([STORAGE_KEYS.SETTINGS, STORAGE_KEYS.MAPPINGS]);
    if (!changedDuringLoad.has(STORAGE_KEYS.SETTINGS)) {
      settings = { ...DEFAULT_SETTINGS, ...stored[STORAGE_KEYS.SETTINGS] as Partial<ExtensionSettings> | undefined };
    }
    if (!changedDuringLoad.has(STORAGE_KEYS.MAPPINGS)) {
      customMappings = (stored[STORAGE_KEYS.MAPPINGS] as FieldOverride[] | undefined) ?? [];
    }
  } catch {
    logger.warn('Failed to load extension configuration, using available settings');
  }
  if (disposed) return;
  changedDuringLoad.clear();
  initialized = true;
  logger.setLevel(settings.logLevel);
  notifySubframeLifecycle('REGISTER_FRAME');
  refreshFields();
}

chrome.storage.onChanged.addListener(applyConfiguration);

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initialize(), { once: true });
} else {
  setTimeout(() => void initialize(), 300);
}

window.addEventListener('unload', () => {
  disposed = true;
  notifySubframeLifecycle('UNREGISTER_FRAME');
  chrome.storage.onChanged.removeListener(applyConfiguration);
  cleanup();
}, { once: true });
