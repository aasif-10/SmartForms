/**
 * SmartForm Saver — Chrome Storage Implementation
 *
 * Concrete storage implementation using chrome.storage.local.
 * Handles all CRUD operations, import/export, and settings.
 *
 * Storage keys:
 *   "sf_values"   → SavedValue[]
 *   "sf_mappings"  → FieldOverride[]
 *   "sf_settings"  → ExtensionSettings
 */

import type {
  SavedValue,
  SemanticField,
  FieldOverride,
  ExtensionSettings,
  ExportData,
  Profile,
  VaultStatus,
} from '../types';
import { DEFAULT_PROFILE_ID, DEFAULT_SETTINGS, EXPORT_VERSION } from '../types';
import type { StorageService } from './storage-service';
import {
  PBKDF2_ITERATIONS,
  createSalt,
  decryptJson,
  deriveVaultKey,
  encryptJson,
  exportKeyBase64,
  fromBase64,
  importKeyBase64,
  isEncryptedPayload,
  toBase64,
} from './crypto-vault';
import { generateId } from '../utils/id';
import { normalizeExcludedDomains } from '../utils/excluded-domains';
import { logger } from '../utils/logger';

export const KEYS = {
  VALUES: 'sf_values',
  MAPPINGS: 'sf_mappings',
  SETTINGS: 'sf_settings',
  PROFILES: 'sf_profiles',
  VAULT_META: 'sf_vault_meta',
} as const;

const SESSION_KEY = 'sf_vault_session_key';
const MIN_PASSPHRASE_LENGTH = 4;

interface VaultMetadata {
  enabled: boolean;
  salt: string;
  iterations: number;
  lastActivityAt?: number;
}

/** Build the default built-in profiles (Personal, Academic, Work). */
export function createDefaultProfiles(now = Date.now()): Profile[] {
  return [
    { id: DEFAULT_PROFILE_ID, name: 'Personal', isDefault: true, createdAt: now, updatedAt: now },
    { id: 'academic', name: 'Academic', isDefault: false, createdAt: now, updatedAt: now },
    { id: 'work', name: 'Work', isDefault: false, createdAt: now, updatedAt: now },
  ];
}

class ChromeStorageService implements StorageService {
  private unlockedKey: CryptoKey | null = null;
  private activeSalt: Uint8Array | null = null;
  private activeIterations = PBKDF2_ITERATIONS;

  // ─── Internal Helpers ────────────────────────────────────────────

  private async get<T>(key: string, defaultValue: T): Promise<T> {
    try {
      const result = await chrome.storage.local.get(key);
      return (result[key] as T) ?? defaultValue;
    } catch (err) {
      logger.error(`Storage read failed for key "${key}"`, err);
      return defaultValue;
    }
  }

  private async set(key: string, value: unknown): Promise<void> {
    try {
      await chrome.storage.local.set({ [key]: value });
    } catch (err) {
      logger.error(`Storage write failed for key "${key}"`, err);
      throw new Error('Unable to save information. Please try again.');
    }
  }

  private async remove(key: string): Promise<void> {
    try {
      await chrome.storage.local.remove?.(key);
    } catch {
      await chrome.storage.local.set({ [key]: undefined });
    }
  }

  private async saveSessionKey(key: CryptoKey | null): Promise<void> {
    const session = chrome.storage?.session;
    if (!session) return;
    try {
      if (key) {
        const exported = await exportKeyBase64(key);
        await session.set({ [SESSION_KEY]: exported });
      } else {
        await session.remove?.(SESSION_KEY);
      }
    } catch {
      // Session storage may be unavailable in test environments
    }
  }

  private async loadSessionKey(): Promise<CryptoKey | null> {
    const session = chrome.storage?.session;
    if (!session) return null;
    try {
      const res = await session.get(SESSION_KEY);
      const raw = res?.[SESSION_KEY];
      if (typeof raw === 'string' && raw.length > 0) {
        return await importKeyBase64(raw);
      }
    } catch {
      // Ignore malformed session key
    }
    return null;
  }

  private async getVaultMeta(): Promise<VaultMetadata | null> {
    const meta = await this.get<VaultMetadata | null>(KEYS.VAULT_META, null);
    if (!meta || !meta.enabled) return null;
    return meta;
  }

  private async ensureUnlocked(): Promise<{ key: CryptoKey; salt: Uint8Array; iterations: number } | null> {
    const meta = await this.getVaultMeta();
    if (!meta) return null;

    const settings = await this.getSettings();
    const timeoutMs = (settings.autoLockMinutes ?? 15) * 60_000;
    if (
      timeoutMs > 0 &&
      typeof meta.lastActivityAt === 'number' &&
      Date.now() - meta.lastActivityAt > timeoutMs
    ) {
      await this.lockVault();
      throw new Error('Vault is locked. Unlock SmartForm Saver to access saved values.');
    }

    if (!this.unlockedKey) {
      const sessionKey = await this.loadSessionKey();
      if (sessionKey) {
        this.unlockedKey = sessionKey;
      }
    }

    if (!this.unlockedKey) {
      throw new Error('Vault is locked. Unlock SmartForm Saver to access saved values.');
    }

    this.activeSalt = fromBase64(meta.salt);
    this.activeIterations = meta.iterations || PBKDF2_ITERATIONS;

    // Refresh activity timestamp when unlocked
    await this.set(KEYS.VAULT_META, { ...meta, lastActivityAt: Date.now() });

    return {
      key: this.unlockedKey,
      salt: this.activeSalt,
      iterations: this.activeIterations,
    };
  }

  private async readValues(): Promise<SavedValue[]> {
    const ctx = await this.ensureUnlocked();
    const raw = await this.get<unknown>(KEYS.VALUES, []);

    if (!ctx) {
      return Array.isArray(raw) ? (raw as SavedValue[]) : [];
    }

    if (isEncryptedPayload(raw)) {
      return decryptJson<SavedValue[]>(raw, ctx.key);
    }

    return Array.isArray(raw) ? (raw as SavedValue[]) : [];
  }

  private async writeValues(values: SavedValue[]): Promise<void> {
    const ctx = await this.ensureUnlocked();
    if (!ctx) {
      await this.set(KEYS.VALUES, values);
      return;
    }

    const encrypted = await encryptJson(values, ctx.key, ctx.salt, ctx.iterations);
    await this.set(KEYS.VALUES, encrypted);
  }

  // ─── Vault Security ──────────────────────────────────────────────

  async getVaultStatus(): Promise<VaultStatus> {
    const meta = await this.getVaultMeta();
    const settings = await this.getSettings();
    const autoLockMinutes = settings.autoLockMinutes ?? 15;

    if (!meta) {
      return { lockEnabled: false, isLocked: false, autoLockMinutes };
    }

    try {
      await this.ensureUnlocked();
      return { lockEnabled: true, isLocked: false, autoLockMinutes };
    } catch {
      return { lockEnabled: true, isLocked: true, autoLockMinutes };
    }
  }

  async enableVaultLock(passphrase: string): Promise<void> {
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
    }
    const existingMeta = await this.getVaultMeta();
    if (existingMeta) {
      throw new Error('Passphrase lock is already enabled.');
    }

    const raw = await this.get<unknown>(KEYS.VALUES, []);
    const values = Array.isArray(raw) ? (raw as SavedValue[]) : [];

    const salt = createSalt();
    const key = await deriveVaultKey(passphrase, salt, PBKDF2_ITERATIONS);
    const encrypted = await encryptJson(values, key, salt, PBKDF2_ITERATIONS);

    await this.set(KEYS.VALUES, encrypted);
    await this.set(KEYS.VAULT_META, {
      enabled: true,
      salt: toBase64(salt),
      iterations: PBKDF2_ITERATIONS,
      lastActivityAt: Date.now(),
    });

    this.unlockedKey = key;
    this.activeSalt = salt;
    this.activeIterations = PBKDF2_ITERATIONS;
    await this.saveSessionKey(key);
    logger.info('Enabled local passphrase lock');
  }

  async unlockVault(passphrase: string): Promise<void> {
    const meta = await this.getVaultMeta();
    if (!meta) return;

    const salt = fromBase64(meta.salt);
    const iterations = meta.iterations || PBKDF2_ITERATIONS;
    const key = await deriveVaultKey(passphrase, salt, iterations);

    const raw = await this.get<unknown>(KEYS.VALUES, []);
    if (isEncryptedPayload(raw)) {
      try {
        await decryptJson<SavedValue[]>(raw, key);
      } catch {
        throw new Error('Incorrect passphrase.');
      }
    }

    this.unlockedKey = key;
    this.activeSalt = salt;
    this.activeIterations = iterations;
    await this.set(KEYS.VAULT_META, { ...meta, lastActivityAt: Date.now() });
    await this.saveSessionKey(key);
    logger.info('Vault unlocked');
  }

  async lockVault(): Promise<void> {
    this.unlockedKey = null;
    this.activeSalt = null;
    await this.saveSessionKey(null);
    logger.info('Vault locked');
  }

  async disableVaultLock(passphrase: string): Promise<void> {
    const meta = await this.getVaultMeta();
    if (!meta) return;

    await this.unlockVault(passphrase);
    const values = await this.readValues();

    await this.set(KEYS.VALUES, values);
    await this.remove(KEYS.VAULT_META);
    await this.lockVault();
    logger.info('Disabled local passphrase lock');
  }

  async changeVaultPassphrase(currentPassphrase: string, nextPassphrase: string): Promise<void> {
    if (nextPassphrase.length < MIN_PASSPHRASE_LENGTH) {
      throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
    }
    const meta = await this.getVaultMeta();
    if (!meta) {
      throw new Error('Passphrase lock is not enabled.');
    }

    await this.unlockVault(currentPassphrase);
    const values = await this.readValues();

    const newSalt = createSalt();
    const newKey = await deriveVaultKey(nextPassphrase, newSalt, PBKDF2_ITERATIONS);
    const encrypted = await encryptJson(values, newKey, newSalt, PBKDF2_ITERATIONS);

    await this.set(KEYS.VALUES, encrypted);
    await this.set(KEYS.VAULT_META, {
      enabled: true,
      salt: toBase64(newSalt),
      iterations: PBKDF2_ITERATIONS,
      lastActivityAt: Date.now(),
    });

    this.unlockedKey = newKey;
    this.activeSalt = newSalt;
    this.activeIterations = PBKDF2_ITERATIONS;
    await this.saveSessionKey(newKey);
    logger.info('Changed vault passphrase');
  }

  // ─── Profiles ────────────────────────────────────────────────────

  async getProfiles(): Promise<Profile[]> {
    const stored = await this.get<Profile[] | undefined>(KEYS.PROFILES, undefined);
    if (!Array.isArray(stored) || stored.length === 0) {
      const defaults = createDefaultProfiles();
      await this.set(KEYS.PROFILES, defaults);
      return defaults;
    }

    const hasDefault = stored.some((p) => p.id === DEFAULT_PROFILE_ID || p.isDefault);
    if (!hasDefault) {
      const now = Date.now();
      const restored: Profile[] = [
        { id: DEFAULT_PROFILE_ID, name: 'Personal', isDefault: true, createdAt: now, updatedAt: now },
        ...stored,
      ];
      await this.set(KEYS.PROFILES, restored);
      return restored;
    }

    return stored;
  }

  async saveProfile(profile: Partial<Profile> & { name: string }): Promise<Profile> {
    const name = profile.name?.trim() ?? '';
    if (!name) {
      throw new Error('Profile name cannot be empty.');
    }

    const profiles = await this.getProfiles();
    const duplicate = profiles.some((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    if (duplicate) {
      throw new Error(`A profile named "${name}" already exists.`);
    }

    const now = Date.now();
    const newProfile: Profile = {
      id: profile.id && profile.id !== DEFAULT_PROFILE_ID ? profile.id : generateId(),
      name,
      isDefault: false,
      createdAt: profile.createdAt ?? now,
      updatedAt: now,
    };

    profiles.push(newProfile);
    await this.set(KEYS.PROFILES, profiles);
    logger.info(`Created profile: ${newProfile.name}`);
    return newProfile;
  }

  async updateProfile(id: string, updates: Partial<Profile>): Promise<void> {
    const profiles = await this.getProfiles();
    const index = profiles.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new Error('Profile not found.');
    }

    let nextName = profiles[index].name;
    if (updates.name !== undefined) {
      nextName = updates.name.trim();
      if (!nextName) {
        throw new Error('Profile name cannot be empty.');
      }
      const duplicate = profiles.some(
        (p, i) => i !== index && p.name.trim().toLowerCase() === nextName.toLowerCase(),
      );
      if (duplicate) {
        throw new Error(`A profile named "${nextName}" already exists.`);
      }
    }

    profiles[index] = {
      ...profiles[index],
      ...updates,
      id: profiles[index].id,
      name: nextName,
      isDefault: profiles[index].id === DEFAULT_PROFILE_ID ? true : profiles[index].isDefault,
      updatedAt: Date.now(),
    };

    await this.set(KEYS.PROFILES, profiles);
    logger.info(`Updated profile: ${profiles[index].name}`);
  }

  async deleteProfile(id: string): Promise<void> {
    const profiles = await this.getProfiles();
    const target = profiles.find((p) => p.id === id);
    if (!target) {
      logger.warn(`Profile not found for deletion: ${id}`);
      return;
    }
    if (target.id === DEFAULT_PROFILE_ID || target.isDefault) {
      throw new Error('Cannot delete the default profile.');
    }

    const remaining = profiles.filter((p) => p.id !== id);
    await this.set(KEYS.PROFILES, remaining);

    // Reassign orphaned values to the default profile so no data is lost
    const allValues = await this.getAllValues();
    let valuesChanged = false;
    const migratedValues = allValues.map((v) => {
      if (v.profileId === id) {
        valuesChanged = true;
        return { ...v, profileId: DEFAULT_PROFILE_ID, updatedAt: Date.now() };
      }
      return v;
    });
    if (valuesChanged) {
      await this.writeValues(migratedValues);
    }

    const settings = await this.getSettings();
    if (settings.activeProfileId === id) {
      await this.updateSettings({ activeProfileId: DEFAULT_PROFILE_ID });
    }

    logger.info(`Deleted profile: ${target.name}`);
  }

  async setActiveProfile(profileId: string): Promise<void> {
    const profiles = await this.getProfiles();
    if (!profiles.some((p) => p.id === profileId)) {
      throw new Error('Profile not found.');
    }
    await this.updateSettings({ activeProfileId: profileId });
    logger.info(`Switched active profile to: ${profileId}`);
  }

  // ─── Saved Values ───────────────────────────────────────────────

  async getAllValues(): Promise<SavedValue[]> {
    const values = await this.readValues();
    if (values.length === 0) return values;

    let migrated = false;
    const normalized = values.map((v) => {
      if (!v.profileId) {
        migrated = true;
        return { ...v, profileId: DEFAULT_PROFILE_ID };
      }
      return v;
    });

    if (migrated) {
      await this.getProfiles();
      await this.writeValues(normalized);
      logger.info('Migrated legacy saved values to default profile');
    }

    return normalized;
  }

  async getValuesForField(
    field: SemanticField,
    profileId?: string,
    includeFallback = true,
  ): Promise<SavedValue[]> {
    const all = await this.getAllValues();
    const targetProfileId =
      profileId ?? (await this.getSettings()).activeProfileId ?? DEFAULT_PROFILE_ID;

    const matching = all.filter((v) => v.field === field);
    const primary = matching.filter(
      (v) => (v.profileId ?? DEFAULT_PROFILE_ID) === targetProfileId,
    );
    if (!includeFallback) {
      return primary;
    }

    const secondary = matching.filter(
      (v) => (v.profileId ?? DEFAULT_PROFILE_ID) !== targetProfileId,
    );
    return [...primary, ...secondary];
  }

  async saveValue(value: SavedValue): Promise<void> {
    const all = await this.getAllValues();
    const activeProfileId =
      value.profileId ?? (await this.getSettings()).activeProfileId ?? DEFAULT_PROFILE_ID;
    const entry: SavedValue = {
      ...value,
      id: value.id || generateId(),
      profileId: activeProfileId,
    };
    all.push(entry);
    await this.writeValues(all);
    logger.info(`Saved value for field: ${entry.field}`);
  }

  async updateValue(id: string, updates: Partial<SavedValue>): Promise<void> {
    const all = await this.getAllValues();
    const index = all.findIndex((v) => v.id === id);
    if (index === -1) {
      logger.warn(`Value not found for update: ${id}`);
      return;
    }
    all[index] = { ...all[index], ...updates, updatedAt: Date.now() };
    await this.writeValues(all);
    logger.info(`Updated value for field: ${all[index].field}`);
  }

  async deleteValue(id: string): Promise<void> {
    const all = await this.getAllValues();
    const filtered = all.filter((v) => v.id !== id);
    if (filtered.length === all.length) {
      logger.warn(`Value not found for deletion: ${id}`);
      return;
    }
    await this.writeValues(filtered);
    logger.info('Deleted saved value');
  }

  async findValueByContent(field: SemanticField, content: string): Promise<SavedValue | null> {
    const values = await this.getValuesForField(field);
    return values.find((v) => v.value === content) ?? null;
  }

  // ─── Custom Mappings ─────────────────────────────────────────────

  async getCustomMappings(): Promise<FieldOverride[]> {
    return this.get<FieldOverride[]>(KEYS.MAPPINGS, []);
  }

  async saveCustomMapping(mapping: FieldOverride): Promise<void> {
    const all = await this.getCustomMappings();
    if (!mapping.id) {
      mapping.id = generateId();
    }
    // Remove any existing mapping with the same pattern + hostname
    const filtered = all.filter(
      (m) => !(m.pattern === mapping.pattern && m.hostname === mapping.hostname)
    );
    filtered.push(mapping);
    await this.set(KEYS.MAPPINGS, filtered);
    logger.info(`Saved custom mapping: "${mapping.pattern}" → ${mapping.semanticField}`);
  }

  async deleteCustomMapping(id: string): Promise<void> {
    const all = await this.getCustomMappings();
    const filtered = all.filter((m) => m.id !== id);
    await this.set(KEYS.MAPPINGS, filtered);
    logger.info('Deleted custom mapping');
  }

  // ─── Settings ────────────────────────────────────────────────────

  async getSettings(): Promise<ExtensionSettings> {
    const saved = await this.get<Partial<ExtensionSettings>>(KEYS.SETTINGS, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      excludedDomains: normalizeExcludedDomains(saved.excludedDomains),
      activeProfileId: saved.activeProfileId || DEFAULT_PROFILE_ID,
    };
  }

  async updateSettings(updates: Partial<ExtensionSettings>): Promise<void> {
    const current = await this.getSettings();
    const merged = { ...current, ...updates };
    merged.excludedDomains = normalizeExcludedDomains(merged.excludedDomains);
    merged.activeProfileId = merged.activeProfileId || DEFAULT_PROFILE_ID;
    await this.set(KEYS.SETTINGS, merged);
    logger.info('Updated settings');
  }

  // ─── Import / Export ─────────────────────────────────────────────

  async exportAll(): Promise<ExportData> {
    const values = await this.getAllValues();
    const mappings = await this.getCustomMappings();
    const profiles = await this.getProfiles();
    const settings = await this.getSettings();

    return {
      version: EXPORT_VERSION,
      exportedAt: Date.now(),
      values: values.map((v) => ({
        field: v.field,
        value: v.value,
        label: v.label,
        profileId: v.profileId ?? DEFAULT_PROFILE_ID,
      })),
      customMappings: mappings,
      profiles,
      activeProfileId: settings.activeProfileId,
    };
  }

  async importData(
    data: ExportData,
    mergeStrategy: 'merge' | 'replace'
  ): Promise<{ imported: number; skipped: number }> {
    // Validate
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid backup file. No data was changed.');
    }
    if (data.version !== EXPORT_VERSION) {
      throw new Error(`Unsupported export version: ${data.version}. Expected: ${EXPORT_VERSION}`);
    }
    if (!Array.isArray(data.values)) {
      throw new Error('Invalid backup file: missing values array. No data was changed.');
    }

    const now = Date.now();
    const profileIdMap = new Map<string, string>();
    let targetProfiles: Profile[] =
      mergeStrategy === 'merge' ? await this.getProfiles() : createDefaultProfiles(now);

    if (Array.isArray(data.profiles) && data.profiles.length > 0) {
      if (mergeStrategy === 'replace') {
        const importedProfiles: Profile[] = [];
        for (const p of data.profiles) {
          if (!p?.id || !p?.name || typeof p.name !== 'string') continue;
          const trimmed = p.name.trim();
          if (!trimmed) continue;
          if (!importedProfiles.some((existing) => existing.id === p.id)) {
            importedProfiles.push({
              id: p.id,
              name: trimmed,
              isDefault: p.id === DEFAULT_PROFILE_ID || Boolean(p.isDefault),
              createdAt: p.createdAt ?? now,
              updatedAt: p.updatedAt ?? now,
            });
            profileIdMap.set(p.id, p.id);
          }
        }
        if (importedProfiles.length > 0) {
          if (!importedProfiles.some((p) => p.id === DEFAULT_PROFILE_ID || p.isDefault)) {
            importedProfiles.unshift({
              id: DEFAULT_PROFILE_ID,
              name: 'Personal',
              isDefault: true,
              createdAt: now,
              updatedAt: now,
            });
          }
          targetProfiles = importedProfiles;
        }
      } else {
        for (const p of data.profiles) {
          if (!p?.id || !p?.name || typeof p.name !== 'string') continue;
          const trimmed = p.name.trim();
          if (!trimmed) continue;
          const byId = targetProfiles.find((existing) => existing.id === p.id);
          if (byId) {
            profileIdMap.set(p.id, byId.id);
            continue;
          }
          const byName = targetProfiles.find(
            (existing) => existing.name.trim().toLowerCase() === trimmed.toLowerCase(),
          );
          if (byName) {
            profileIdMap.set(p.id, byName.id);
            continue;
          }
          const newId = p.id === DEFAULT_PROFILE_ID ? generateId() : p.id;
          targetProfiles.push({
            id: newId,
            name: trimmed,
            isDefault: false,
            createdAt: p.createdAt ?? now,
            updatedAt: p.updatedAt ?? now,
          });
          profileIdMap.set(p.id, newId);
        }
      }
      await this.set(KEYS.PROFILES, targetProfiles);
    } else if (mergeStrategy === 'replace') {
      await this.set(KEYS.PROFILES, targetProfiles);
    }

    const validProfileIds = new Set(targetProfiles.map((p) => p.id));
    const currentSettings = await this.getSettings();
    const fallbackProfileId = validProfileIds.has(currentSettings.activeProfileId)
      ? currentSettings.activeProfileId
      : DEFAULT_PROFILE_ID;

    const existing = mergeStrategy === 'merge' ? await this.getAllValues() : [];
    let imported = 0;
    let skipped = 0;

    for (const item of data.values) {
      if (!item.field || !item.value || typeof item.value !== 'string') {
        skipped++;
        continue;
      }

      const mappedProfileId = item.profileId ? profileIdMap.get(item.profileId) ?? item.profileId : undefined;
      const targetProfileId =
        mappedProfileId && validProfileIds.has(mappedProfileId)
          ? mappedProfileId
          : fallbackProfileId;

      // In merge mode, skip duplicates (same field + value + profile)
      if (mergeStrategy === 'merge') {
        const isDuplicate = existing.some(
          (e) =>
            e.field === item.field &&
            e.value === item.value &&
            (e.profileId ?? DEFAULT_PROFILE_ID) === targetProfileId,
        );
        if (isDuplicate) {
          skipped++;
          continue;
        }
      }

      const newValue: SavedValue = {
        id: generateId(),
        field: item.field,
        value: item.value,
        label: item.label,
        profileId: targetProfileId,
        createdAt: now,
        updatedAt: now,
        usageCount: 0,
      };

      existing.push(newValue);
      imported++;
    }

    await this.writeValues(existing);

    if (mergeStrategy === 'replace') {
      const nextActive =
        data.activeProfileId && validProfileIds.has(data.activeProfileId)
          ? data.activeProfileId
          : DEFAULT_PROFILE_ID;
      await this.updateSettings({ activeProfileId: nextActive });
    }

    // Import custom mappings if present
    if (Array.isArray(data.customMappings)) {
      const existingMappings =
        mergeStrategy === 'merge' ? await this.getCustomMappings() : [];
      for (const mapping of data.customMappings) {
        if (mapping.pattern && mapping.semanticField) {
          const isDuplicate = existingMappings.some(
            (m) => m.pattern === mapping.pattern && m.hostname === mapping.hostname
          );
          if (!isDuplicate) {
            existingMappings.push({
              ...mapping,
              id: generateId(),
              createdAt: mapping.createdAt ?? now,
            });
          }
        }
      }
      await this.set(KEYS.MAPPINGS, existingMappings);
    }

    logger.info(`Import complete: ${imported} imported, ${skipped} skipped`);
    return { imported, skipped };
  }

  // ─── Maintenance ─────────────────────────────────────────────────

  async clearAll(): Promise<void> {
    this.unlockedKey = null;
    this.activeSalt = null;
    await this.saveSessionKey(null);
    await chrome.storage.local.clear();
    logger.info('All data cleared');
  }
}

/** Singleton storage service instance. */
export const chromeStorage = new ChromeStorageService();
