import React, { useState } from 'react';
import { DEFAULT_PROFILE_ID } from '../shared/types';
import { useStorage } from './hooks/useStorage';
import { useSettings } from './hooks/useSettings';
import { useProfiles } from './hooks/useProfiles';
import { useVault } from './hooks/useVault';
import { SearchBar } from './components/SearchBar';
import { SavedValuesList } from './components/SavedValuesList';
import { AddValueForm } from './components/AddValueForm';
import { SettingsPanel } from './components/SettingsPanel';
import { ImportExport } from './components/ImportExport';
import { VaultLockScreen } from './components/VaultLockScreen';
import {
  LogoIcon,
  SavedIcon,
  AddIcon,
  SettingsIcon,
  LockIcon,
} from './components/Icons';

type Tab = 'saved' | 'add' | 'settings';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('saved');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllProfiles, setShowAllProfiles] = useState(false);
  const storage = useStorage();
  const { settings, updateSettings, setActiveProfile, refreshSettings } = useSettings();
  const { profiles, refreshProfiles } = useProfiles();
  const vault = useVault();
  const [isFilling, setIsFilling] = useState(false);
  const [fillMessage, setFillMessage] = useState('');

  const isVaultLocked = vault.status.lockEnabled && vault.status.isLocked;

  const activeProfileId = settings.activeProfileId || DEFAULT_PROFILE_ID;
  const activeProfileName =
    profiles.find((p) => p.id === activeProfileId)?.name ?? 'Personal';
  const visibleValues = showAllProfiles
    ? storage.values
    : storage.values.filter((v) => (v.profileId ?? DEFAULT_PROFILE_ID) === activeProfileId);


  const handleFillEntireForm = async () => {
    setIsFilling(true);
    setFillMessage('');

    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      if (!tab.id) {
        setFillMessage('No active tab found.');
        return;
      }

      const response = await chrome.tabs.sendMessage(tab.id, {
        type: 'FILL_FORM',
      });

      if (!response?.success) {
        setFillMessage(response?.error ?? 'Could not fill this page.');
        return;
      }

      const count = response.data?.count ?? 0;
      setFillMessage(
        count > 0
          ? `Successfully filled ${count} field${count === 1 ? '' : 's'}.`
          : 'No eligible empty fields found.',
      );
    } catch {
      setFillMessage('Cannot access this page. Try refreshing it first.');
    } finally {
      setIsFilling(false);
    }
  };
  const handleEdit = async (id: string, updates: Record<string, unknown>) => {
    await storage.updateValue(id, updates);
  };

  const handleDelete = async (id: string) => {
    await storage.deleteValue(id);
  };

  const handleProfileChange = async (nextProfileId: string) => {
    const ok = await setActiveProfile(nextProfileId);
    if (!ok) {
      storage.setError('Failed to switch profile');
    }
  };

  const handleImport = async (
    data: Parameters<typeof storage.importData>[0],
    strategy: 'merge' | 'replace',
  ) => {
    const result = await storage.importData(data, strategy);
    if (result) {
      await Promise.all([refreshProfiles(), refreshSettings()]);
    }
    return result;
  };

  const handleClearAll = async () => {
    const ok = await storage.clearAll();
    if (ok) {
      await Promise.all([refreshProfiles(), refreshSettings(), vault.refreshStatus()]);
    }
    return ok;
  };

  const handleUnlock = async (passphrase: string) => {
    const ok = await vault.unlock(passphrase);
    if (ok) {
      storage.setError(null);
      await Promise.all([storage.refresh(), refreshProfiles(), refreshSettings()]);
    }
    return ok;
  };

  return (
    <div className="sf-popup">
      {/* Header */}
      <header className="sf-popup-header">
        <div className="sf-popup-logo">
          <div className="sf-logo-badge">
            <LogoIcon size={14} />
          </div>
          <h1 className="sf-logo-text">SmartForm Saver</h1>
        </div>
        <div className="sf-header-status">
          {vault.status.lockEnabled && !vault.status.isLocked && (
            <button
              type="button"
              className="sf-btn sf-btn-secondary sf-btn-small sf-lock-btn"
              onClick={() => void vault.lock()}
              aria-label="Lock vault"
            >
              <LockIcon size={12} />
              <span>Lock</span>
            </button>
          )}
          {settings.enabled ? (
            <span className="sf-status-active">
              <span className="sf-status-dot">•</span> Autofill on
            </span>
          ) : (
            <span className="sf-disabled-badge" aria-label="Extension disabled">
              Autofill off
            </span>
          )}
        </div>
      </header>

      {isVaultLocked ? (
        <main className="sf-popup-content">
          <VaultLockScreen
            error={vault.error}
            onUnlock={handleUnlock}
            onClearError={() => vault.setError(null)}
          />
        </main>
      ) : (
        <>
          {/* Active Profile Bar */}
          {profiles.length > 0 && (
            <div className="sf-profile-bar">
              <label className="sf-profile-bar-label" htmlFor="sf-popup-profile-select">
                Profile
              </label>
              <select
                id="sf-popup-profile-select"
                className="sf-profile-select"
                value={activeProfileId}
                onChange={(e) => void handleProfileChange(e.target.value)}
                aria-label="Active profile"
              >
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Navigation */}
          <nav className="sf-popup-nav" role="tablist" aria-label="Main navigation">
        <button
          className={`sf-nav-tab ${activeTab === 'saved' ? 'active' : ''}`}
          onClick={() => setActiveTab('saved')}
          role="tab"
          aria-selected={activeTab === 'saved'}
          id="tab-saved"
        >
          <SavedIcon size={15} />
          <span>Saved</span>
        </button>
        <button
          className={`sf-nav-tab ${activeTab === 'add' ? 'active' : ''}`}
          onClick={() => setActiveTab('add')}
          role="tab"
          aria-selected={activeTab === 'add'}
          id="tab-add"
        >
          <AddIcon size={15} />
          <span>Add</span>
        </button>
        <button
          className={`sf-nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
          role="tab"
          aria-selected={activeTab === 'settings'}
          id="tab-settings"
        >
          <SettingsIcon size={15} />
          <span>Settings</span>
        </button>
      </nav>

      {/* Content */}
      <main className="sf-popup-content">
        <div className="sf-fill-form">
          <button
            className="sf-btn sf-btn-primary sf-btn-block"
            onClick={handleFillEntireForm}
            disabled={isFilling || !settings.enabled}
          >
            {isFilling ? 'Filling form...' : 'Fill Entire Form'}
          </button>

          {fillMessage && (
            <p className="sf-fill-form-status" role="status">
              {fillMessage}
            </p>
          )}
        </div>
        {/* Error Banner */}
        {storage.error && (
          <div className="sf-error-banner" role="alert">
            <span>{storage.error}</span>
            <button onClick={() => storage.setError(null)} aria-label="Dismiss error">✕</button>
          </div>
        )}

        {activeTab === 'saved' && (
          <>
            {storage.values.length > 0 && (
              <div className="sf-saved-controls">
                <SearchBar value={searchQuery} onChange={setSearchQuery} />
                {profiles.length > 1 && (
                  <button
                    type="button"
                    className={`sf-profile-scope-btn ${showAllProfiles ? 'active' : ''}`}
                    onClick={() => setShowAllProfiles((prev) => !prev)}
                    aria-pressed={showAllProfiles}
                  >
                    {showAllProfiles ? 'Showing: All profiles' : `Showing: ${activeProfileName}`}
                  </button>
                )}
              </div>
            )}
            {storage.loading ? (
              <div className="sf-loading">
                <div className="sf-spinner" aria-label="Loading" />
              </div>
            ) : (
              <SavedValuesList
                values={visibleValues}
                searchQuery={searchQuery}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onAddClick={() => setActiveTab('add')}
                profiles={profiles}
                showProfileBadge={showAllProfiles}
                emptyTitle={
                  !showAllProfiles && storage.values.length > 0
                    ? `No saved values in ${activeProfileName}`
                    : undefined
                }
                emptySubtitle={
                  !showAllProfiles && storage.values.length > 0
                    ? 'Add information for this profile, or toggle to view all profiles.'
                    : undefined
                }
              />
            )}
          </>
        )}

        {activeTab === 'add' && (
          <AddValueForm
            onSave={storage.saveValue}
            onCancel={() => setActiveTab('saved')}
            profiles={profiles}
            activeProfileId={activeProfileId}
          />
        )}

        {activeTab === 'settings' && (
          <>
            <SettingsPanel settings={settings} onUpdate={updateSettings} />
            <ImportExport
              onExport={storage.exportData}
              onImport={handleImport}
              onClearAll={handleClearAll}
            />
          </>
        )}
      </main>
        </>
      )}

      {/* Footer */}
      <footer className="sf-popup-footer">
        <span className="sf-footer-left">
          <LockIcon size={13} />
          <span>Stored on this device only</span>
        </span>
        <button
          className="sf-footer-link"
          onClick={() => chrome.runtime.openOptionsPage()}
          aria-label="Open settings page"
        >
          All settings
        </button>
      </footer>
    </div>
  );
};
