import React, { useState } from 'react';
import { DEFAULT_PROFILE_ID } from '../shared/types';
import type { Profile, SavedValue } from '../shared/types';

interface ProfilesManagerProps {
  profiles: Profile[];
  activeProfileId: string;
  values: SavedValue[];
  loading: boolean;
  error: string | null;
  onClearError: () => void;
  onCreateProfile: (name: string) => Promise<Profile | null>;
  onRenameProfile: (id: string, name: string) => Promise<boolean>;
  onDeleteProfile: (id: string) => Promise<boolean>;
  onSetActiveProfile: (id: string) => Promise<boolean>;
  onValuesChanged: () => Promise<void>;
}

export const ProfilesManager: React.FC<ProfilesManagerProps> = ({
  profiles,
  activeProfileId,
  values,
  loading,
  error,
  onClearError,
  onCreateProfile,
  onRenameProfile,
  onDeleteProfile,
  onSetActiveProfile,
  onValuesChanged,
}) => {
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [status, setStatus] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const displayError = localError ?? error;

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setLocalError('Please enter a profile name.');
      return;
    }

    setSaving(true);
    setLocalError(null);
    setStatus('');
    onClearError();

    const created = await onCreateProfile(trimmed);
    if (created) {
      setNewName('');
      setStatus(`Created profile "${created.name}".`);
    }
    setSaving(false);
  };

  const handleStartEdit = (profile: Profile) => {
    setEditingId(profile.id);
    setEditingName(profile.name);
    setLocalError(null);
    setStatus('');
    onClearError();
  };

  const handleSaveRename = async (id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setLocalError('Profile name cannot be empty.');
      return;
    }

    setSaving(true);
    setLocalError(null);
    onClearError();

    const ok = await onRenameProfile(id, trimmed);
    if (ok) {
      setEditingId(null);
      setEditingName('');
      setStatus('Profile renamed.');
    }
    setSaving(false);
  };

  const handleDelete = async (profile: Profile) => {
    setSaving(true);
    setLocalError(null);
    setStatus('');
    onClearError();

    const ok = await onDeleteProfile(profile.id);
    if (ok) {
      await onValuesChanged();
      setStatus(`Deleted "${profile.name}". Its saved values were moved to Personal.`);
    }
    setSaving(false);
  };

  const handleSetActive = async (profile: Profile) => {
    setSaving(true);
    setLocalError(null);
    setStatus('');
    onClearError();

    const ok = await onSetActiveProfile(profile.id);
    if (ok) {
      setStatus(`Switched active profile to "${profile.name}".`);
    } else {
      setLocalError('Failed to switch active profile.');
    }
    setSaving(false);
  };

  const getValueCount = (profileId: string) =>
    values.filter((v) => (v.profileId ?? DEFAULT_PROFILE_ID) === profileId).length;

  return (
    <div className="sf-options-section sf-profiles-manager">
      <h2 className="sf-section-heading">Profiles</h2>
      <p className="sf-mappings-description">
        Organize your saved form values into separate profiles (such as Personal, Academic, or Work).
        Autofill and newly saved inputs use the active profile.
      </p>

      {displayError && <div className="sf-form-error" role="alert">{displayError}</div>}
      {status && <div className="sf-mapping-success" role="status">{status}</div>}

      <form className="sf-mapping-form" onSubmit={handleCreate}>
        <h3 className="sf-mapping-form-title">Create a new profile</h3>
        <div className="sf-form-group">
          <label className="sf-form-label" htmlFor="sf-profile-name-input">
            Profile name
          </label>
          <input
            id="sf-profile-name-input"
            className="sf-form-input"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              setLocalError(null);
            }}
            placeholder="e.g. Internship Applications"
            maxLength={60}
            disabled={saving}
          />
        </div>
        <button
          type="submit"
          className="sf-btn sf-btn-primary"
          disabled={saving || !newName.trim()}
        >
          {saving ? 'Saving...' : 'Create profile'}
        </button>
      </form>

      <h3 className="sf-mapping-list-title">
        Saved profiles
        <span className="sf-mapping-count">{profiles.length}</span>
      </h3>

      {loading ? (
        <p className="sf-mappings-empty">Loading profiles...</p>
      ) : (
        <div className="sf-profiles-list" role="list">
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            const isDefault = profile.id === DEFAULT_PROFILE_ID || Boolean(profile.isDefault);
            const count = getValueCount(profile.id);
            const isEditing = editingId === profile.id;

            return (
              <div key={profile.id} className="sf-mapping-card" role="listitem">
                <div className="sf-mapping-card-content">
                  {isEditing ? (
                    <div className="sf-profile-edit-row">
                      <input
                        className="sf-form-input"
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        aria-label={`Rename ${profile.name}`}
                        maxLength={60}
                        autoFocus
                      />
                    </div>
                  ) : (
                    <>
                      <div className="sf-mapping-pattern">{profile.name}</div>
                      <div className="sf-mapping-meta">
                        <span className="sf-mapping-hostname">
                          {count} saved {count === 1 ? 'value' : 'values'}
                        </span>
                        {isActive && <span className="sf-mapping-field">Active</span>}
                        {isDefault && <span className="sf-value-label-badge">Default</span>}
                      </div>
                    </>
                  )}
                </div>

                <div className="sf-profile-actions">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        className="sf-btn sf-btn-primary sf-btn-small"
                        onClick={() => void handleSaveRename(profile.id)}
                        disabled={saving}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="sf-btn sf-btn-secondary sf-btn-small"
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                        }}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      {!isActive && (
                        <button
                          type="button"
                          className="sf-btn sf-btn-secondary sf-btn-small"
                          onClick={() => void handleSetActive(profile)}
                          disabled={saving}
                        >
                          Set active
                        </button>
                      )}
                      <button
                        type="button"
                        className="sf-btn sf-btn-secondary sf-btn-small"
                        onClick={() => handleStartEdit(profile)}
                        disabled={saving}
                        aria-label={`Rename ${profile.name}`}
                      >
                        Rename
                      </button>
                      {!isDefault && (
                        <button
                          type="button"
                          className="sf-btn sf-btn-danger sf-btn-small"
                          onClick={() => void handleDelete(profile)}
                          disabled={saving}
                          aria-label={`Delete ${profile.name}`}
                        >
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
