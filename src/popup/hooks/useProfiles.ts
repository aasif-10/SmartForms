/**
 * SmartForm Saver — useProfiles Hook
 *
 * React hook for loading, creating, renaming, and deleting user profiles
 * via the background service worker.
 */

import { useState, useEffect, useCallback } from 'react';
import type { Profile, ExtensionMessage, ExtensionResponse } from '../../shared/types';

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

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await sendMessage<Profile[]>({ type: 'GET_PROFILES' });
      if (resp.success && resp.data) {
        setProfiles(resp.data);
      } else {
        setError(resp.error ?? 'Failed to load profiles');
      }
    } catch {
      setError('Failed to load profiles');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const createProfile = useCallback(async (name: string): Promise<Profile | null> => {
    const resp = await sendMessage<Profile>({
      type: 'SAVE_PROFILE',
      payload: { profile: { name } },
    });
    if (resp.success && resp.data) {
      await loadProfiles();
      return resp.data;
    }
    setError(resp.error ?? 'Failed to create profile');
    return null;
  }, [loadProfiles]);

  const renameProfile = useCallback(async (id: string, name: string): Promise<boolean> => {
    const resp = await sendMessage<void>({
      type: 'UPDATE_PROFILE',
      payload: { id, updates: { name } },
    });
    if (resp.success) {
      await loadProfiles();
      return true;
    }
    setError(resp.error ?? 'Failed to rename profile');
    return false;
  }, [loadProfiles]);

  const deleteProfile = useCallback(async (id: string): Promise<boolean> => {
    const resp = await sendMessage<void>({
      type: 'DELETE_PROFILE',
      payload: { id },
    });
    if (resp.success) {
      await loadProfiles();
      return true;
    }
    setError(resp.error ?? 'Failed to delete profile');
    return false;
  }, [loadProfiles]);

  return {
    profiles,
    loading,
    error,
    setError,
    createProfile,
    renameProfile,
    deleteProfile,
    refreshProfiles: loadProfiles,
  };
}
