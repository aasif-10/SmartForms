/**
 * SmartForm Saver — Local Passphrase Lock & AES-GCM Vault Tests
 */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE_ID, DEFAULT_SETTINGS } from '../shared/types';
import type { ExtensionMessage, SavedValue, VaultStatus } from '../shared/types';
import {
  createSalt,
  decryptJson,
  deriveVaultKey,
  encryptJson,
  exportKeyBase64,
  importKeyBase64,
  isEncryptedPayload,
} from '../shared/storage/crypto-vault';
import { SecurityVault } from '../options/SecurityVault';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Web Crypto Vault primitives', () => {
  it('encrypts and decrypts JSON with PBKDF2 + AES-GCM and rejects wrong passphrases', async () => {
    const salt = createSalt();
    const key = await deriveVaultKey('correct-horse-battery', salt, 10_000);
    const payload = await encryptJson({ secret: 'ada@example.com' }, key, salt, 10_000);

    expect(isEncryptedPayload(payload)).toBe(true);
    expect(payload.ciphertext).not.toContain('ada@example.com');

    const decrypted = await decryptJson<{ secret: string }>(payload, 'correct-horse-battery');
    expect(decrypted.secret).toBe('ada@example.com');

    const exported = await exportKeyBase64(key);
    const reimported = await importKeyBase64(exported);
    const decryptedWithImported = await decryptJson<{ secret: string }>(payload, reimported);
    expect(decryptedWithImported.secret).toBe('ada@example.com');

    await expect(decryptJson(payload, 'wrong-passphrase')).rejects.toThrow();
  });
});

describe('ChromeStorageService encrypted vault lifecycle', () => {
  const localStore: Record<string, unknown> = {};
  const sessionStore: Record<string, unknown> = {};

  function stubChrome() {
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: { addListener: vi.fn() },
        onInstalled: { addListener: vi.fn() },
      },
      tabs: {
        onRemoved: { addListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn((key: string) => Promise.resolve({ [key]: localStore[key] })),
          set: vi.fn((items: Record<string, unknown>) => {
            Object.assign(localStore, items);
            return Promise.resolve();
          }),
          remove: vi.fn((key: string) => {
            delete localStore[key];
            return Promise.resolve();
          }),
          clear: vi.fn(() => {
            Object.keys(localStore).forEach((k) => delete localStore[k]);
            return Promise.resolve();
          }),
        },
        session: {
          get: vi.fn((key: string) => Promise.resolve({ [key]: sessionStore[key] })),
          set: vi.fn((items: Record<string, unknown>) => {
            Object.assign(sessionStore, items);
            return Promise.resolve();
          }),
          remove: vi.fn((key: string) => {
            delete sessionStore[key];
            return Promise.resolve();
          }),
        },
      },
    });
  }

  beforeEach(() => {
    vi.resetModules();
    Object.keys(localStore).forEach((k) => delete localStore[k]);
    Object.keys(sessionStore).forEach((k) => delete sessionStore[k]);
    stubChrome();
  });

  it('encrypts existing values at rest, gates locked reads, and supports unlock/change/disable', async () => {
    const { chromeStorage } = await import('../shared/storage/chrome-storage');

    const sample: SavedValue = {
      id: 'v1',
      field: 'email',
      value: 'private@example.com',
      profileId: DEFAULT_PROFILE_ID,
      createdAt: 1,
      updatedAt: 1,
      usageCount: 0,
    };
    await chromeStorage.saveValue(sample);
    expect(Array.isArray(localStore.sf_values)).toBe(true);

    await chromeStorage.enableVaultLock('pass-1234');
    expect(isEncryptedPayload(localStore.sf_values)).toBe(true);
    expect(JSON.stringify(localStore.sf_values)).not.toContain('private@example.com');

    await chromeStorage.saveValue({
      id: 'v2',
      field: 'phone',
      value: '555-0199',
      createdAt: 2,
      updatedAt: 2,
      usageCount: 0,
    });
    expect(isEncryptedPayload(localStore.sf_values)).toBe(true);

    await chromeStorage.lockVault();
    expect(await chromeStorage.getVaultStatus()).toMatchObject({
      lockEnabled: true,
      isLocked: true,
    });
    await expect(chromeStorage.getAllValues()).rejects.toThrow('Vault is locked');
    await expect(chromeStorage.getValuesForField('email')).rejects.toThrow('Vault is locked');

    await expect(chromeStorage.unlockVault('wrong-pass')).rejects.toThrow('Incorrect passphrase');
    await chromeStorage.unlockVault('pass-1234');

    const all = await chromeStorage.getAllValues();
    expect(all.map((v) => v.value)).toEqual(['private@example.com', '555-0199']);

    // Simulate MV3 service worker restart restoring key from chrome.storage.session
    vi.resetModules();
    stubChrome();
    const { chromeStorage: restartedStorage } = await import('../shared/storage/chrome-storage');
    expect(await restartedStorage.getVaultStatus()).toMatchObject({
      lockEnabled: true,
      isLocked: false,
    });
    expect((await restartedStorage.getAllValues()).length).toBe(2);

    await restartedStorage.changeVaultPassphrase('pass-1234', 'next-5678');
    await restartedStorage.lockVault();
    await expect(restartedStorage.unlockVault('pass-1234')).rejects.toThrow('Incorrect passphrase');

    await restartedStorage.disableVaultLock('next-5678');
    expect(await restartedStorage.getVaultStatus()).toMatchObject({
      lockEnabled: false,
      isLocked: false,
    });
    expect(Array.isArray(localStore.sf_values)).toBe(true);
  });

  it('gates GET_VALUES_FOR_FIELD in service-worker when locked', async () => {
    const sw = await import('../background/service-worker');
    const { chromeStorage } = await import('../shared/storage/chrome-storage');

    await chromeStorage.saveValue({
      id: 'v1',
      field: 'email',
      value: 'locked@example.com',
      createdAt: 1,
      updatedAt: 1,
      usageCount: 0,
    });

    await sw.handleMessage({ type: 'ENABLE_VAULT_LOCK', payload: { passphrase: 'secret' } });
    await sw.handleMessage({ type: 'LOCK_VAULT' });

    const lockedRes = await sw.handleMessage({
      type: 'GET_VALUES_FOR_FIELD',
      payload: { field: 'email' },
    });
    expect(lockedRes.success).toBe(false);
    expect(lockedRes.error).toContain('Vault is locked');

    await sw.handleMessage({ type: 'UNLOCK_VAULT', payload: { passphrase: 'secret' } });
    const unlockedRes = await sw.handleMessage({
      type: 'GET_VALUES_FOR_FIELD',
      payload: { field: 'email' },
    });
    expect(unlockedRes.success).toBe(true);
    expect((unlockedRes.data as SavedValue[])[0].value).toBe('locked@example.com');
  });
});

describe('VaultLockScreen in Popup & SecurityVault in Options', () => {
  it('shows Vault Locked screen in Popup until unlocked, then loads values', async () => {
    let locked = true;
    const saved: SavedValue[] = [
      {
        id: 'v1',
        field: 'email',
        value: 'unlocked@example.com',
        profileId: DEFAULT_PROFILE_ID,
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ];

    const sendMessage = vi.fn((message: ExtensionMessage, reply: (resp: unknown) => void) => {
      switch (message.type) {
        case 'GET_VAULT_STATUS':
          reply({
            success: true,
            data: { lockEnabled: true, isLocked: locked, autoLockMinutes: 15 } satisfies VaultStatus,
          });
          break;
        case 'UNLOCK_VAULT': {
          const pass = (message.payload as { passphrase?: string })?.passphrase;
          if (pass === 'open-sesame') {
            locked = false;
            reply({ success: true });
          } else {
            reply({ success: false, error: 'Incorrect passphrase.' });
          }
          break;
        }
        case 'GET_ALL_VALUES':
          if (locked) {
            reply({ success: false, error: 'Vault is locked.' });
          } else {
            reply({ success: true, data: saved });
          }
          break;
        case 'GET_SETTINGS':
          reply({ success: true, data: { ...DEFAULT_SETTINGS } });
          break;
        case 'GET_PROFILES':
          reply({
            success: true,
            data: [{ id: DEFAULT_PROFILE_ID, name: 'Personal', isDefault: true, createdAt: 1, updatedAt: 1 }],
          });
          break;
        default:
          reply({ success: true });
      }
    });

    vi.stubGlobal('chrome', {
      runtime: { sendMessage, openOptionsPage: vi.fn() },
      tabs: { query: vi.fn() },
    });

    const { App: PopupApp } = await import('../popup/App');
    render(<PopupApp />);

    await screen.findByText('Vault Locked');
    expect(screen.queryByText('unlocked@example.com')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fill Entire Form' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await screen.findByText('Incorrect passphrase.');

    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'open-sesame' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));

    await screen.findByText('unlocked@example.com');
    expect(screen.getByRole('button', { name: 'Lock vault' })).toBeTruthy();
  });

  it('validates and enables passphrase lock in SecurityVault', async () => {
    const onEnableLock = vi.fn().mockResolvedValue(true);

    render(
      <SecurityVault
        status={{ lockEnabled: false, isLocked: false, autoLockMinutes: 15 }}
        error={null}
        onClearError={vi.fn()}
        onEnableLock={onEnableLock}
        onDisableLock={vi.fn()}
        onChangePassphrase={vi.fn()}
        onLockNow={vi.fn()}
        onUpdateAutoLock={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Passphrase'), { target: { value: 'abcd' } });
    fireEvent.change(screen.getByLabelText('Confirm passphrase'), { target: { value: 'efgh' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enable passphrase lock' }));
    expect(screen.getByRole('alert').textContent).toContain('do not match');
    expect(onEnableLock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Confirm passphrase'), { target: { value: 'abcd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enable passphrase lock' }));
    await waitFor(() => expect(onEnableLock).toHaveBeenCalledWith('abcd'));
  });
});
