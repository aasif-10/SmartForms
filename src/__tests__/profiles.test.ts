/**
 * SmartForm Saver — Multi-Profile Storage & Content Sync Tests
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE_ID, DEFAULT_SETTINGS, EXPORT_VERSION } from '../shared/types';
import type { ExportData, ExtensionMessage, ExtensionSettings, FieldOverride, SavedValue } from '../shared/types';

// ─── Storage Tests ──────────────────────────────────────────────────────────

describe('Multi-Profile Storage & Migration', () => {
  const store: Record<string, unknown> = {};

  beforeEach(() => {
    vi.resetModules();
    Object.keys(store).forEach((k) => delete store[k]);
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn((key: string | string[]) => {
            if (Array.isArray(key)) {
              const out: Record<string, unknown> = {};
              for (const k of key) out[k] = store[k];
              return Promise.resolve(out);
            }
            return Promise.resolve({ [key]: store[key] });
          }),
          set: vi.fn((items: Record<string, unknown>) => {
            Object.assign(store, items);
            return Promise.resolve();
          }),
          clear: vi.fn(() => {
            Object.keys(store).forEach((k) => delete store[k]);
            return Promise.resolve();
          }),
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('seeds Personal (default), Academic, and Work profiles when none exist', async () => {
    const { chromeStorage } = await import('../shared/storage/chrome-storage');
    const profiles = await chromeStorage.getProfiles();

    expect(profiles.map((p) => p.name)).toEqual(['Personal', 'Academic', 'Work']);
    expect(profiles[0].id).toBe(DEFAULT_PROFILE_ID);
    expect(profiles[0].isDefault).toBe(true);
  });

  it('migrates legacy saved values without profileId to the default profile', async () => {
    store.sf_values = [
      {
        id: 'legacy-1',
        field: 'email',
        value: 'legacy@example.com',
        createdAt: 100,
        updatedAt: 100,
        usageCount: 2,
      },
    ];

    const { chromeStorage } = await import('../shared/storage/chrome-storage');
    const values = await chromeStorage.getAllValues();

    expect(values).toHaveLength(1);
    expect(values[0].profileId).toBe(DEFAULT_PROFILE_ID);
    expect(Array.isArray(store.sf_profiles)).toBe(true);
  });

  it('creates, renames, switches, and deletes non-default profiles while reassigning values', async () => {
    const { chromeStorage } = await import('../shared/storage/chrome-storage');

    const created = await chromeStorage.saveProfile({ name: 'Freelance' });
    expect(created.name).toBe('Freelance');
    expect(created.isDefault).toBe(false);

    await expect(chromeStorage.saveProfile({ name: '  freelance ' }))
      .rejects.toThrow('already exists');

    await chromeStorage.setActiveProfile(created.id);
    expect((await chromeStorage.getSettings()).activeProfileId).toBe(created.id);

    await chromeStorage.saveValue({
      id: 'val-freelance',
      field: 'email',
      value: 'hello@freelance.dev',
      createdAt: 1,
      updatedAt: 1,
      usageCount: 0,
    });

    await chromeStorage.updateProfile(created.id, { name: 'Consulting' });
    const updatedProfiles = await chromeStorage.getProfiles();
    expect(updatedProfiles.find((p) => p.id === created.id)?.name).toBe('Consulting');

    await expect(chromeStorage.deleteProfile(DEFAULT_PROFILE_ID))
      .rejects.toThrow('Cannot delete the default profile');

    await chromeStorage.deleteProfile(created.id);
    const remainingProfiles = await chromeStorage.getProfiles();
    expect(remainingProfiles.some((p) => p.id === created.id)).toBe(false);

    const allValues = await chromeStorage.getAllValues();
    expect(allValues[0].profileId).toBe(DEFAULT_PROFILE_ID);
    expect((await chromeStorage.getSettings()).activeProfileId).toBe(DEFAULT_PROFILE_ID);
  });

  it('prioritizes active profile values first and supports strict profile scoping', async () => {
    const { chromeStorage } = await import('../shared/storage/chrome-storage');

    await chromeStorage.saveValue({
      id: 'p1',
      field: 'email',
      value: 'personal@example.com',
      profileId: DEFAULT_PROFILE_ID,
      createdAt: 1,
      updatedAt: 1,
      usageCount: 0,
    });
    await chromeStorage.saveValue({
      id: 'w1',
      field: 'email',
      value: 'work@company.com',
      profileId: 'work',
      createdAt: 2,
      updatedAt: 2,
      usageCount: 0,
    });

    await chromeStorage.setActiveProfile('work');

    const prioritized = await chromeStorage.getValuesForField('email');
    expect(prioritized.map((v) => v.value)).toEqual([
      'work@company.com',
      'personal@example.com',
    ]);

    const strictWork = await chromeStorage.getValuesForField('email', 'work', false);
    expect(strictWork.map((v) => v.value)).toEqual(['work@company.com']);
  });

  it('exports and imports profiles while staying backwards-compatible with legacy backups', async () => {
    const { chromeStorage } = await import('../shared/storage/chrome-storage');
    const custom = await chromeStorage.saveProfile({ name: 'Scholarship' });
    await chromeStorage.setActiveProfile(custom.id);
    await chromeStorage.saveValue({
      id: 's1',
      field: 'college',
      value: 'State University',
      profileId: custom.id,
      createdAt: 1,
      updatedAt: 1,
      usageCount: 0,
    });

    const exported = await chromeStorage.exportAll();
    expect(exported.version).toBe(EXPORT_VERSION);
    expect(exported.activeProfileId).toBe(custom.id);
    expect(exported.profiles?.some((p) => p.name === 'Scholarship')).toBe(true);
    expect(exported.values[0].profileId).toBe(custom.id);

    // Replace everything with exported backup
    await chromeStorage.clearAll();
    const replaceRes = await chromeStorage.importData(exported, 'replace');
    expect(replaceRes).toEqual({ imported: 1, skipped: 0 });
    expect((await chromeStorage.getSettings()).activeProfileId).toBe(custom.id);

    // Merge a legacy backup without profiles or profileId
    const legacyBackup: ExportData = {
      version: EXPORT_VERSION,
      exportedAt: Date.now(),
      values: [{ field: 'phone', value: '555-9999' }],
    };
    const mergeRes = await chromeStorage.importData(legacyBackup, 'merge');
    expect(mergeRes).toEqual({ imported: 1, skipped: 0 });
  });
});

// ─── Content Script Active Profile Sync Tests ───────────────────────────────

describe('Content script active profile sync & FILL_FORM', () => {
  type ChangeListener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;
  type MessageListener = (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ) => boolean;

  const storageListeners = new Set<ChangeListener>();
  const messageListeners = new Set<MessageListener>();

  const profileData: Record<string, SavedValue[]> = {
    [DEFAULT_PROFILE_ID]: [
      {
        id: 'p-email',
        field: 'email',
        value: 'personal@example.test',
        profileId: DEFAULT_PROFILE_ID,
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ],
    work: [
      {
        id: 'w-email',
        field: 'email',
        value: 'work@company.test',
        profileId: 'work',
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ],
  };

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    storageListeners.clear();
    messageListeners.clear();

    vi.stubGlobal('CSS', { escape: (id: string) => id });
    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage: vi.fn((message: ExtensionMessage, reply: (response: unknown) => void) => {
          if (message.type === 'GET_VALUES_FOR_FIELD') {
            const payload = message.payload as {
              field?: string;
              profileId?: string;
              includeFallback?: boolean;
            };
            const pid = payload.profileId ?? DEFAULT_PROFILE_ID;
            const primary = (profileData[pid] ?? []).filter((v) => v.field === payload.field);
            if (payload.includeFallback === false) {
              reply({ success: true, data: primary });
              return;
            }
            const others = Object.entries(profileData)
              .filter(([k]) => k !== pid)
              .flatMap(([, list]) => list.filter((v) => v.field === payload.field));
            reply({ success: true, data: [...primary, ...others] });
            return;
          }
          reply({ success: true });
        }),
        onMessage: {
          addListener: (listener: MessageListener) => messageListeners.add(listener),
        },
      },
      storage: {
        local: {
          get: vi.fn(async () => ({
            sf_settings: { ...DEFAULT_SETTINGS },
            sf_mappings: [] as FieldOverride[],
          })),
        },
        onChanged: {
          addListener: (listener: ChangeListener) => storageListeners.add(listener),
          removeListener: (listener: ChangeListener) => storageListeners.delete(listener),
        },
      },
    });

    document.body.innerHTML =
      '<form><label for="email">Email</label><input type="email" id="email" style="position: fixed" /><input type="text" name="a" /><input type="text" name="b" /></form>';
  });

  afterEach(() => {
    window.dispatchEvent(new Event('unload'));
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('refreshes suggestions and fills form using the newly active profile', async () => {
    const input = document.querySelector<HTMLInputElement>('#email')!;
    input.focus();

    await import('../content/content');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await vi.advanceTimersByTimeAsync(300);

    const getChipText = () =>
      document.querySelector('#smartform-saver-shadow-host')?.shadowRoot?.querySelector('.sf-suggestion')?.textContent ?? '';

    expect(getChipText()).toContain('personal@example.test');

    // Switch active profile to 'work' via storage change
    const nextSettings: ExtensionSettings = { ...DEFAULT_SETTINGS, activeProfileId: 'work' };
    for (const listener of storageListeners) {
      listener({ sf_settings: { newValue: nextSettings } }, 'local');
    }
    await vi.advanceTimersByTimeAsync(0);

    expect(getChipText()).toContain('work@company.test');

    // Trigger FILL_FORM and confirm it fills work@company.test
    const [handler] = [...messageListeners];
    const responsePromise = new Promise<{ success: boolean; data?: { count: number } }>((resolve) => {
      handler({ type: 'FILL_FORM' }, {} as chrome.runtime.MessageSender, (res) =>
        resolve(res as { success: boolean; data?: { count: number } }),
      );
    });
    const res = await responsePromise;
    expect(res.success).toBe(true);
    expect(res.data?.count).toBe(1);
    expect(input.value).toBe('work@company.test');
  });
});
