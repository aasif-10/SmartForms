/**
 * SmartForm Saver — useSettings Hook
 */

import { useState, useEffect, useCallback } from 'react';
import type { ExtensionSettings, ExtensionMessage, ExtensionResponse } from '../../shared/types';
import { DEFAULT_SETTINGS } from '../../shared/types';

function sendMessage<T>(message: ExtensionMessage): Promise<ExtensionResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response: ExtensionResponse<T>) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(response ?? { success: false, error: 'No response' });
      }
    });
  });
}

export function useSettings() {
  const [settings, setSettings] = useState<ExtensionSettings>({ ...DEFAULT_SETTINGS });
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async () => {
    const resp = await sendMessage<ExtensionSettings>({ type: 'GET_SETTINGS' });
    if (resp.success && resp.data) {
      setSettings(resp.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const updateSettings = useCallback(async (updates: Partial<ExtensionSettings>) => {
    const response = await sendMessage<void>({
      type: 'UPDATE_SETTINGS',
      payload: updates,
    });
    if (!response.success) return false;
    setSettings(previous => ({ ...previous, ...updates }));
    return true;
  }, []);

  const setActiveProfile = useCallback(async (profileId: string) => {
    const response = await sendMessage<void>({
      type: 'SET_ACTIVE_PROFILE',
      payload: { profileId },
    });
    if (!response.success) return false;
    setSettings(previous => ({ ...previous, activeProfileId: profileId }));
    return true;
  }, []);

  return { settings, loading, updateSettings, setActiveProfile, refreshSettings: loadSettings };
}
