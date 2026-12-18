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

// ─── Message Router ──────────────────────────────────────────────────

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: ExtensionResponse) => void
  ): boolean => {
    // Handle the message asynchronously
    handleMessage(message)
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

export async function handleMessage(message: ExtensionMessage): Promise<ExtensionResponse> {
  try {
    return await dispatchMessage(message);
  } catch (err) {
    logger.error(`Message handler error for ${message.type}`, err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

async function dispatchMessage(message: ExtensionMessage): Promise<ExtensionResponse> {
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

    // ─── Vault Security ──────────────────────────────────────────────

    case 'GET_VAULT_STATUS': {
      const status = await chromeStorage.getVaultStatus();
      return { success: true, data: status };
    }

    case 'ENABLE_VAULT_LOCK': {
      const passphrase = payload?.passphrase as string | undefined;
      if (!passphrase) return { success: false, error: 'Missing passphrase parameter' };
      await chromeStorage.enableVaultLock(passphrase);
      return { success: true };
    }

    case 'DISABLE_VAULT_LOCK': {
      const passphrase = payload?.passphrase as string | undefined;
      if (!passphrase) return { success: false, error: 'Missing passphrase parameter' };
      await chromeStorage.disableVaultLock(passphrase);
      return { success: true };
    }

    case 'CHANGE_VAULT_PASSPHRASE': {
      const currentPassphrase = payload?.currentPassphrase as string | undefined;
      const nextPassphrase = payload?.nextPassphrase as string | undefined;
      if (!currentPassphrase || !nextPassphrase) {
        return { success: false, error: 'Missing passphrase parameters' };
      }
      await chromeStorage.changeVaultPassphrase(currentPassphrase, nextPassphrase);
      return { success: true };
    }

    case 'UNLOCK_VAULT': {
      const passphrase = payload?.passphrase as string | undefined;
      if (!passphrase) return { success: false, error: 'Missing passphrase parameter' };
      await chromeStorage.unlockVault(passphrase);
      return { success: true };
    }

    case 'LOCK_VAULT': {
      await chromeStorage.lockVault();
      return { success: true };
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
