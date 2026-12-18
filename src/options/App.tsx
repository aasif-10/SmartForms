import React, { useState } from 'react';
import { DEFAULT_PROFILE_ID } from '../shared/types';
import { CustomMappings } from './CustomMappings';
import { ProfilesManager } from './ProfilesManager';
import { SecurityVault } from './SecurityVault';
import { useSettings } from '../popup/hooks/useSettings';
import { useStorage } from '../popup/hooks/useStorage';
import { useProfiles } from '../popup/hooks/useProfiles';
import { useVault } from '../popup/hooks/useVault';
import { SettingsPanel } from '../popup/components/SettingsPanel';
import { ImportExport } from '../popup/components/ImportExport';
import { SavedValuesList } from '../popup/components/SavedValuesList';
import { AddValueForm } from '../popup/components/AddValueForm';
import { SearchBar } from '../popup/components/SearchBar';
import { VaultLockScreen } from '../popup/components/VaultLockScreen';

type Section = 'saved' | 'add' | 'settings' | 'data' | 'mappings' | 'profiles' | 'security';

export const App: React.FC = () => {
  const [section, setSection] = useState<Section>('settings');
  const [searchQuery, setSearchQuery] = useState('');
  const [profileFilter, setProfileFilter] = useState<string>('all');
  const { settings, updateSettings, setActiveProfile, refreshSettings } = useSettings();
  const storage = useStorage();
  const profilesState = useProfiles();
  const vault = useVault();

  const isVaultLocked = vault.status.lockEnabled && vault.status.isLocked;

  const activeProfileId = settings.activeProfileId || DEFAULT_PROFILE_ID;
  const filteredValues = profileFilter === 'all'
    ? storage.values
    : storage.values.filter((v) => (v.profileId ?? DEFAULT_PROFILE_ID) === profileFilter);

  const handleImport = async (
    data: Parameters<typeof storage.importData>[0],
    strategy: 'merge' | 'replace',
  ) => {
    const result = await storage.importData(data, strategy);
    if (result) {
      await Promise.all([profilesState.refreshProfiles(), refreshSettings()]);
    }
    return result;
  };

  const handleClearAll = async () => {
    const ok = await storage.clearAll();
    if (ok) {
      await Promise.all([profilesState.refreshProfiles(), refreshSettings(), vault.refreshStatus()]);
    }
    return ok;
  };

  const handleUnlock = async (passphrase: string) => {
    const ok = await vault.unlock(passphrase);
    if (ok) {
      storage.setError(null);
      await Promise.all([storage.refresh(), profilesState.refreshProfiles(), refreshSettings()]);
    }
    return ok;
  };

  const handleUpdateAutoLock = async (minutes: number) => {
    const ok = await updateSettings({ autoLockMinutes: minutes });
    if (ok) {
      await vault.refreshStatus();
    }
    return ok;
  };

  return (
    <div className="sf-options">
      <header className="sf-options-header">
        <div className="sf-options-logo">
          <span className="sf-logo-icon">⚡</span>
          <div>
            <h1 className="sf-options-title">SmartForm Saver</h1>
            <p className="sf-options-subtitle">Settings & Data Management</p>
          </div>
        </div>
        <span className="sf-options-version">v1.0.0</span>
      </header>

      <div className="sf-options-layout">
        <nav className="sf-options-sidebar" aria-label="Settings navigation">
          <button
            className={`sf-sidebar-item ${section === 'settings' ? 'active' : ''}`}
            onClick={() => setSection('settings')}
          >
            ⚙️ General Settings
          </button>
          <button
            className={`sf-sidebar-item ${section === 'saved' ? 'active' : ''}`}
            onClick={() => setSection('saved')}
          >
            📋 Saved Information
          </button>
          <button
            className={`sf-sidebar-item ${section === 'add' ? 'active' : ''}`}
            onClick={() => setSection('add')}
          >
            ➕ Add Information
          </button>
          <button
            className={`sf-sidebar-item ${section === 'data' ? 'active' : ''}`}
            onClick={() => setSection('data')}
          >
            💾 Import & Export
          </button>
          <button
            className={`sf-sidebar-item ${section === 'mappings' ? 'active' : ''}`}
            onClick={() => setSection('mappings')}
          >
            Custom Mappings
          </button>
          <button
            className={`sf-sidebar-item ${section === 'profiles' ? 'active' : ''}`}
            onClick={() => setSection('profiles')}
          >
            👤 Profiles
          </button>
          <button
            className={`sf-sidebar-item ${section === 'security' ? 'active' : ''}`}
            onClick={() => setSection('security')}
          >
            🔒 Security
          </button>
        </nav>

        <main className="sf-options-main">
          {isVaultLocked ? (
            <VaultLockScreen
              error={vault.error}
              onUnlock={handleUnlock}
              onClearError={() => vault.setError(null)}
            />
          ) : (
            <>
              {storage.error && (
            <div className="sf-error-banner" role="alert">
              <span>{storage.error}</span>
              <button onClick={() => storage.setError(null)}>✕</button>
            </div>
          )}

          {section === 'settings' && (
            <div className="sf-options-section">
              <SettingsPanel settings={settings} onUpdate={updateSettings} />

              <div className="sf-options-about">
                <h4>About</h4>
                <p>SmartForm Saver intelligently saves your form responses and provides smart autofill suggestions.</p>
                <h4>Privacy</h4>
                <p>
                  All data is stored locally on your device using Chrome's storage API.
                  No information is ever sent to external servers.
                  The extension does not collect analytics or track your browsing.
                </p>
              </div>
            </div>
          )}

          {section === 'saved' && (
            <div className="sf-options-section">
              <h2 className="sf-section-heading">Saved Information</h2>
              {profilesState.profiles.length > 0 && (
                <div className="sf-form-group">
                  <label className="sf-form-label" htmlFor="sf-options-profile-filter">
                    Filter by profile
                  </label>
                  <select
                    id="sf-options-profile-filter"
                    className="sf-form-select"
                    value={profileFilter}
                    onChange={(e) => setProfileFilter(e.target.value)}
                  >
                    <option value="all">All profiles</option>
                    {profilesState.profiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {storage.values.length > 0 && (
                <SearchBar value={searchQuery} onChange={setSearchQuery} />
              )}
              <SavedValuesList
                values={filteredValues}
                searchQuery={searchQuery}
                onEdit={(id, updates) => storage.updateValue(id, updates)}
                onDelete={(id) => storage.deleteValue(id)}
                onAddClick={() => setSection('add')}
                profiles={profilesState.profiles}
                showProfileBadge={profileFilter === 'all'}
              />
            </div>
          )}

          {section === 'add' && (
            <div className="sf-options-section">
              <AddValueForm
                onSave={storage.saveValue}
                onCancel={() => setSection('saved')}
                profiles={profilesState.profiles}
                activeProfileId={activeProfileId}
              />
            </div>
          )}

          {section === 'data' && (
            <div className="sf-options-section">
              <ImportExport
                onExport={storage.exportData}
                onImport={handleImport}
                onClearAll={handleClearAll}
              />
            </div>
          )}
          {section === 'mappings' && <CustomMappings />}
          {section === 'profiles' && (
            <ProfilesManager
              profiles={profilesState.profiles}
              activeProfileId={activeProfileId}
              values={storage.values}
              loading={profilesState.loading}
              error={profilesState.error}
              onClearError={() => profilesState.setError(null)}
              onCreateProfile={profilesState.createProfile}
              onRenameProfile={profilesState.renameProfile}
              onDeleteProfile={profilesState.deleteProfile}
              onSetActiveProfile={setActiveProfile}
              onValuesChanged={storage.refresh}
            />
          )}
          {section === 'security' && (
            <SecurityVault
              status={vault.status}
              error={vault.error}
              onClearError={() => vault.setError(null)}
              onEnableLock={vault.enableLock}
              onDisableLock={vault.disableLock}
              onChangePassphrase={vault.changePassphrase}
              onLockNow={vault.lock}
              onUpdateAutoLock={handleUpdateAutoLock}
            />
          )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
