/**
 * SmartForm Saver — Background Service Worker
 *
 * Central message router for the extension. All storage operations
 * are routed through here to ensure data consistency.
 *
 * Handles messages from:
 * - Content scripts (save values, get values, classify)
 * - Popup UI (CRUD, settings, import/export)
 * - Options page (settings, data management)
 */

import { chromeStorage } from '../shared/storage/chrome-storage';
import type {
  ExtensionMessage,
  ExtensionResponse,
  SavedValue,
  SemanticField,
  FieldOverride,
  ExtensionSettings,
  ExportData,
  Profile,
} from '../shared/types';
import { logger } from '../shared/utils/logger';

// ─── Frame Registry for Multi-Frame Autofill ─────────────────────────

const tabFrames = new Map<number, Set<number>>();

/** Record an active frame ID for a browser tab. */
export function registerTabFrame(tabId: number, frameId: number): void {
  let frames = tabFrames.get(tabId);
  if (!frames) {
    frames = new Set<number>();
    tabFrames.set(tabId, frames);
  }
  frames.add(frameId);
}

/** Remove an active frame ID when a frame unloads. */
export function unregisterTabFrame(tabId: number, frameId: number): void {
  const frames = tabFrames.get(tabId);
  if (!frames) return;
  frames.delete(frameId);
  if (frames.size === 0) {
    tabFrames.delete(tabId);
  }
}

/** Remove all tracked frames when a tab closes. */
export function clearTabFrames(tabId: number): void {
  tabFrames.delete(tabId);
}

/** Return sorted unique frame IDs for a tab, always including top frame 0. */
export function getTabFrameIds(tabId: number): number[] {
  const frames = new Set<number>([0]);
  for (const id of tabFrames.get(tabId) ?? []) {
    frames.add(id);
  }
  return Array.from(frames).sort((a, b) => a - b);
}

/**
 * Fan out FILL_FORM across all known frames in `tabId` and aggregate filled counts.
 */
export async function fillTabFrames(tabId: number): Promise<ExtensionResponse<{ count: number }>> {
  const frameIds = getTabFrameIds(tabId);
  const results = await Promise.allSettled(
    frameIds.map((frameId) =>
      chrome.tabs.sendMessage(tabId, { type: 'FILL_FORM' }, { frameId }) as Promise<
        ExtensionResponse<{ count?: number }> | undefined
      >,
    ),
  );

  let totalCount = 0;
  let anySuccess = false;
  let firstError: string | undefined;

  for (const res of results) {
    if (res.status === 'fulfilled' && res.value) {
      if (res.value.success) {
        anySuccess = true;
        totalCount += res.value.data?.count ?? 0;
      } else if (!firstError && res.value.error) {
        firstError = res.value.error;
      }
    }
  }

  if (anySuccess) {
    return { success: true, data: { count: totalCount } };
  }

  return {
    success: false,
    error: firstError ?? 'Cannot access this page. Try refreshing it first.',
  };
}

// ─── Message Router ──────────────────────────────────────────────────

chrome.runtime?.onMessage?.addListener?.(
  (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: ExtensionResponse) => void
  ): boolean => {
    // Handle the message asynchronously
    handleMessage(message, sender)
      .then(sendResponse)
      .catch((err) => {
        logger.error(`Message handler error for ${message.type}`, err);
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      });

    // Return true to indicate async response
    return true;
  }
);

export async function handleMessage(
  message: ExtensionMessage,
  sender?: chrome.runtime.MessageSender,
): Promise<ExtensionResponse> {
  const payload = message.payload as Record<string, unknown> | undefined;

  switch (message.type) {
    // ─── Saved Values ─────────────────────────────────────────────

    case 'GET_ALL_VALUES': {
      const values = await chromeStorage.getAllValues();
      return { success: true, data: values };
    }

    case 'GET_VALUES_FOR_FIELD': {
      const field = payload?.field as SemanticField;
      if (!field) return { success: false, error: 'Missing field parameter' };
      const profileId = payload?.profileId as string | undefined;
      const includeFallback =
        typeof payload?.includeFallback === 'boolean' ? payload.includeFallback : true;
      const values = await chromeStorage.getValuesForField(field, profileId, includeFallback);
      return { success: true, data: values };
    }

    case 'SAVE_VALUE': {
      const value = payload?.value as SavedValue;
      if (!value) return { success: false, error: 'Missing value parameter' };
      await chromeStorage.saveValue(value);
      return { success: true };
    }

    case 'UPDATE_VALUE': {
      const id = payload?.id as string;
      const updates = payload?.updates as Partial<SavedValue>;
      if (!id) return { success: false, error: 'Missing id parameter' };
      await chromeStorage.updateValue(id, updates ?? {});
      return { success: true };
    }

    case 'DELETE_VALUE': {
      const id = payload?.id as string;
      if (!id) return { success: false, error: 'Missing id parameter' };
      await chromeStorage.deleteValue(id);
      return { success: true };
    }

    // ─── Profiles ─────────────────────────────────────────────────

    case 'GET_PROFILES': {
      const profiles = await chromeStorage.getProfiles();
      return { success: true, data: profiles };
    }

    case 'SAVE_PROFILE': {
      const profile = payload?.profile as (Partial<Profile> & { name: string }) | undefined;
      if (!profile?.name) return { success: false, error: 'Missing profile name' };
      const saved = await chromeStorage.saveProfile(profile);
      return { success: true, data: saved };
    }

    case 'UPDATE_PROFILE': {
      const id = payload?.id as string;
      const updates = payload?.updates as Partial<Profile>;
      if (!id) return { success: false, error: 'Missing id parameter' };
      await chromeStorage.updateProfile(id, updates ?? {});
      return { success: true };
    }

    case 'DELETE_PROFILE': {
      const id = payload?.id as string;
      if (!id) return { success: false, error: 'Missing id parameter' };
      await chromeStorage.deleteProfile(id);
      return { success: true };
    }

    case 'SET_ACTIVE_PROFILE': {
      const profileId = payload?.profileId as string;
      if (!profileId) return { success: false, error: 'Missing profileId parameter' };
      await chromeStorage.setActiveProfile(profileId);
      return { success: true };
    }

    // ─── Custom Mappings ──────────────────────────────────────────

    case 'GET_CUSTOM_MAPPINGS': {
      const mappings = await chromeStorage.getCustomMappings();
      return { success: true, data: mappings };
    }

    case 'SAVE_CUSTOM_MAPPING': {
      const mapping = payload?.mapping as FieldOverride;
      if (!mapping) return { success: false, error: 'Missing mapping parameter' };
      await chromeStorage.saveCustomMapping(mapping);
      return { success: true };
    }

    case 'DELETE_CUSTOM_MAPPING': {
      const id = payload?.id as string;
      if (!id) return { success: false, error: 'Missing id parameter' };
      await chromeStorage.deleteCustomMapping(id);
      return { success: true };
    }

    // ─── Settings ─────────────────────────────────────────────────

    case 'GET_SETTINGS': {
      const settings = await chromeStorage.getSettings();
      return { success: true, data: settings };
    }

    case 'UPDATE_SETTINGS': {
      const updates = payload as Partial<ExtensionSettings>;
      await chromeStorage.updateSettings(updates ?? {});
      return { success: true };
    }

    // ─── Import / Export ──────────────────────────────────────────

    case 'EXPORT_DATA': {
      const exportData = await chromeStorage.exportAll();
      return { success: true, data: exportData };
    }

    case 'IMPORT_DATA': {
      const data = payload?.data as ExportData;
      const strategy = (payload?.strategy as 'merge' | 'replace') ?? 'merge';
      if (!data) return { success: false, error: 'Missing data parameter' };
      const result = await chromeStorage.importData(data, strategy);
      return { success: true, data: result };
    }

    // ─── Multi-Frame Autofill ─────────────────────────────────────

    case 'REGISTER_FRAME': {
      const tabId = sender?.tab?.id;
      const frameId = sender?.frameId ?? 0;
      if (typeof tabId === 'number') {
        registerTabFrame(tabId, frameId);
      }
      return { success: true };
    }

    case 'UNREGISTER_FRAME': {
      const tabId = sender?.tab?.id;
      const frameId = sender?.frameId ?? 0;
      if (typeof tabId === 'number') {
        unregisterTabFrame(tabId, frameId);
      }
      return { success: true };
    }

    case 'FILL_ACTIVE_TAB_FORM': {
      const tabId = payload?.tabId as number | undefined;
      if (typeof tabId !== 'number') {
        return { success: false, error: 'Missing tabId parameter' };
      }
      return fillTabFrames(tabId);
    }

    // ─── Maintenance ──────────────────────────────────────────────

    case 'CLEAR_ALL_DATA': {
      await chromeStorage.clearAll();
      return { success: true };
    }

    default:
      return { success: false, error: `Unknown message type: ${message.type}` };
  }
}

chrome.tabs?.onRemoved?.addListener?.((tabId) => {
  clearTabFrames(tabId);
});

// ─── Extension Install/Update ─────────────────────────────────────────

chrome.runtime?.onInstalled?.addListener?.((details) => {
  if (details.reason === 'install') {
    logger.info('SmartForm Saver installed');
    chrome.tabs.create({
      url: chrome.runtime.getURL('src/onboarding/index.html'),
    });
  } else if (details.reason === 'update') {
    logger.info(`SmartForm Saver updated to ${chrome.runtime.getManifest().version}`);
  }
});

logger.info('Background service worker started');
