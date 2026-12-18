/**
 * SmartForm Saver — useVault Hook
 *
 * React hook for managing local passphrase lock status and vault actions
 * via the background service worker.
 */

import { useCallback, useEffect, useState } from 'react';
import type { ExtensionMessage, ExtensionResponse, VaultStatus } from '../../shared/types';

const DEFAULT_VAULT_STATUS: VaultStatus = {
  lockEnabled: false,
  isLocked: false,
  autoLockMinutes: 15,
};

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

export function useVault() {
  const [status, setStatus] = useState<VaultStatus>(DEFAULT_VAULT_STATUS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const resp = await sendMessage<VaultStatus>({ type: 'GET_VAULT_STATUS' });
      if (resp.success && resp.data) {
        setStatus(resp.data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = useCallback(
    async (message: ExtensionMessage, fallbackError: string): Promise<boolean> => {
      setError(null);
      const resp = await sendMessage<void>(message);
      if (resp.success) {
        await loadStatus();
        return true;
      }
      setError(resp.error ?? fallbackError);
      return false;
    },
    [loadStatus],
  );

  const unlock = useCallback(
    (passphrase: string) =>
      runAction({ type: 'UNLOCK_VAULT', payload: { passphrase } }, 'Incorrect passphrase.'),
    [runAction],
  );

  const lock = useCallback(
    () => runAction({ type: 'LOCK_VAULT' }, 'Failed to lock vault.'),
    [runAction],
  );

  const enableLock = useCallback(
    (passphrase: string) =>
      runAction(
        { type: 'ENABLE_VAULT_LOCK', payload: { passphrase } },
        'Failed to enable passphrase lock.',
      ),
    [runAction],
  );

  const disableLock = useCallback(
    (passphrase: string) =>
      runAction(
        { type: 'DISABLE_VAULT_LOCK', payload: { passphrase } },
        'Failed to disable passphrase lock.',
      ),
    [runAction],
  );

  const changePassphrase = useCallback(
    (currentPassphrase: string, nextPassphrase: string) =>
      runAction(
        {
          type: 'CHANGE_VAULT_PASSPHRASE',
          payload: { currentPassphrase, nextPassphrase },
        },
        'Failed to change passphrase.',
      ),
    [runAction],
  );

  return {
    status,
    loading,
    error,
    setError,
    refreshStatus: loadStatus,
    unlock,
    lock,
    enableLock,
    disableLock,
    changePassphrase,
  };
}
