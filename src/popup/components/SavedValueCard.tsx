import React, { useState } from 'react';
import { DEFAULT_PROFILE_ID } from '../../shared/types';
import type { Profile, SavedValue } from '../../shared/types';
import { TAXONOMY_MAP } from '../../shared/constants/taxonomy';
import { CopyIcon, CheckIcon, EditIcon, TrashIcon } from './Icons';

interface SavedValueCardProps {
  value: SavedValue;
  onEdit: (id: string, updates: Partial<SavedValue>) => void;
  onDelete: (id: string) => void;
  profiles?: Profile[];
  profileName?: string;
}

export const SavedValueCard: React.FC<SavedValueCardProps> = ({
  value,
  onEdit,
  onDelete,
  profiles,
  profileName,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value.value);
  const [editLabel, setEditLabel] = useState(value.label ?? '');
  const [editProfileId, setEditProfileId] = useState(value.profileId ?? DEFAULT_PROFILE_ID);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const entry = TAXONOMY_MAP[value.field];
  const fieldLabel = entry?.label ?? value.field;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();

    try {
      await navigator.clipboard.writeText(value.value);
      setCopyStatus('success');
    } catch {
      setCopyStatus('error');
    }

    setTimeout(() => setCopyStatus('idle'), 1500);
  };

  const handleSave = () => {
    if (editValue.trim()) {
      onEdit(value.id, {
        value: editValue.trim(),
        label: editLabel.trim() || undefined,
        ...(profiles && profiles.length > 0 ? { profileId: editProfileId } : {}),
      });
      setIsEditing(false);
    }
  };

  const handleCancel = () => {
    setEditValue(value.value);
    setEditLabel(value.label ?? '');
    setEditProfileId(value.profileId ?? DEFAULT_PROFILE_ID);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSave();
    if (e.key === 'Escape') handleCancel();
  };

  if (isEditing) {
    return (
      <div className="sf-value-card sf-value-card-editing">
        <div className="sf-value-field-name">{fieldLabel}</div>
        <input
          className="sf-edit-input"
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Value"
          aria-label={`Edit ${fieldLabel} value`}
          autoFocus
        />
        <input
          className="sf-edit-input sf-edit-label"
          value={editLabel}
          onChange={(e) => setEditLabel(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Label (optional)"
          aria-label={`Edit ${fieldLabel} label`}
        />
        {profiles && profiles.length > 1 && (
          <select
            className="sf-form-select sf-edit-profile-select"
            value={editProfileId}
            onChange={(e) => setEditProfileId(e.target.value)}
            aria-label={`Edit ${fieldLabel} profile`}
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        )}
        <div className="sf-value-actions-editing">
          <button className="sf-btn sf-btn-small sf-btn-primary" onClick={handleSave}>
            Save
          </button>
          <button className="sf-btn sf-btn-small sf-btn-secondary" onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sf-value-card" role="listitem">
      <div className="sf-value-card-body">
        <div className="sf-value-header">
          <span className="sf-value-field-name">{fieldLabel}</span>
          {value.label && <span className="sf-value-label-badge">{value.label}</span>}
          {profileName && <span className="sf-value-profile-badge">{profileName}</span>}
        </div>
        <div className="sf-value-content">{value.value}</div>
      </div>
      <div className="sf-value-actions">
        <button
          className={`sf-btn-icon ${copyStatus === 'success' ? 'sf-copied' : ''}`}
          onClick={handleCopy}
          aria-label={`Copy ${fieldLabel}`}
          title={copyStatus === 'success' ? 'Copied!' : 'Copy to clipboard'}
        >
          {copyStatus === 'success' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        </button>
        <span className="sf-copy-feedback" role="status" aria-live="polite">
          {copyStatus === 'success' ? 'Copied!' : copyStatus === 'error' ? 'Unable to copy. Please try again.' : ''}
        </span>
        <button
          className="sf-btn-icon"
          onClick={() => {
            setEditValue(value.value);
            setEditLabel(value.label ?? '');
            setEditProfileId(value.profileId ?? DEFAULT_PROFILE_ID);
            setIsEditing(true);
          }}
          aria-label={`Edit ${fieldLabel}`}
          title="Edit"
        >
          <EditIcon size={13} />
        </button>
        <button
          className="sf-btn-icon sf-btn-icon-danger"
          onClick={() => onDelete(value.id)}
          aria-label={`Delete ${fieldLabel}`}
          title="Delete"
        >
          <TrashIcon size={13} />
        </button>
      </div>
    </div>
  );
};
