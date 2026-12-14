import React, { useCallback, useEffect, useState } from 'react';
import type {
  ExtensionMessage,
  ExtensionResponse,
  FieldOverride,
  SemanticField,
} from '../shared/types';
import { FIELD_TAXONOMY } from '../shared/constants/taxonomy';
import { generateId } from '../shared/utils/id';

function sendMessage<T>(message: ExtensionMessage): Promise<ExtensionResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response: ExtensionResponse<T>) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(response ?? { success: false, error: 'No response from background service' });
      }
    });
  });
}

export const CustomMappings: React.FC = () => {
  const [mappings, setMappings] = useState<FieldOverride[]>([]);
  const [pattern, setPattern] = useState('');
  const [semanticField, setSemanticField] = useState<SemanticField>('full_name');
  const [hostname, setHostname] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState('');

  const loadMappings = useCallback(async () => {
    setLoading(true);
    const response = await sendMessage<FieldOverride[]>({ type: 'GET_CUSTOM_MAPPINGS' });
    if (response.success) {
      setMappings(response.data ?? []);
      setError(null);
    } else {
      setError(response.error ?? 'Failed to load custom mappings');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadMappings();
  }, [loadMappings]);

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedPattern = pattern.trim();
    const normalizedHostname = hostname.trim().toLowerCase();

    if (!normalizedPattern) {
      setError('Please enter a field pattern.');
      return;
    }

    if (normalizedHostname && !/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(normalizedHostname)) {
      setError('Please enter a valid hostname, without a protocol or path.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess('');

    const mapping: FieldOverride = {
      id: generateId(),
      pattern: normalizedPattern,
      semanticField,
      ...(normalizedHostname ? { hostname: normalizedHostname } : {}),
      createdAt: Date.now(),
    };

    const response = await sendMessage<void>({
      type: 'SAVE_CUSTOM_MAPPING',
      payload: { mapping },
    });

    if (response.success) {
      setPattern('');
      setHostname('');
      setSuccess('Custom mapping saved successfully.');
      await loadMappings();
    } else {
      setError(response.error ?? 'Failed to save mapping');
    }

    setSaving(false);
  };

  const handleDelete = async (id: string) => {
    setError(null);
    setSuccess('');

    const response = await sendMessage<void>({
      type: 'DELETE_CUSTOM_MAPPING',
      payload: { id },
    });

    if (response.success) {
      setMappings((current) => current.filter((mapping) => mapping.id !== id));
      setSuccess('Mapping deleted successfully.');
    } else {
      setError(response.error ?? 'Failed to delete mapping');
    }
  };

  const getFieldLabel = (field: SemanticField) =>
    FIELD_TAXONOMY.find((entry) => entry.key === field)?.label ?? field;

  return (
    <div className="sf-options-section sf-custom-mappings">
      <h2 className="sf-section-heading">Custom Field Mappings</h2>
      <p className="sf-mappings-description">
        Teach SmartForm Saver how to recognize fields with custom labels.
        You can optionally restrict a mapping to a specific website.
      </p>

      {error && <div className="sf-form-error" role="alert">{error}</div>}
      {success && <div className="sf-mapping-success" role="status">{success}</div>}

      <form className="sf-mapping-form" onSubmit={handleSave}>
        <h3 className="sf-mapping-form-title">Add a custom mapping</h3>

        <div className="sf-form-group">
          <label className="sf-form-label" htmlFor="mapping-pattern">
            Field pattern
          </label>
          <input
            id="mapping-pattern"
            className="sf-form-input"
            value={pattern}
            onChange={(event) => setPattern(event.target.value)}
            placeholder="e.g. Your registered mobile number"
            maxLength={200}
            required
          />
        </div>

        <div className="sf-form-group">
          <label className="sf-form-label" htmlFor="mapping-semantic">
            Semantic field
          </label>
          <select
            id="mapping-semantic"
            className="sf-form-select"
            value={semanticField}
            onChange={(event) => setSemanticField(event.target.value as SemanticField)}
          >
            {FIELD_TAXONOMY.filter((entry) => !entry.sensitive).map((entry) => (
              <option key={entry.key} value={entry.key}>{entry.label}</option>
            ))}
          </select>
        </div>

        <div className="sf-form-group">
          <label className="sf-form-label" htmlFor="mapping-hostname">
            Hostname <span className="sf-form-optional">(optional)</span>
          </label>
          <input
            id="mapping-hostname"
            className="sf-form-input"
            value={hostname}
            onChange={(event) => setHostname(event.target.value)}
            placeholder="e.g. example.com"
            maxLength={253}
          />
        </div>

        <div className="sf-form-actions">
          <button className="sf-btn sf-btn-primary" type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save Mapping'}
          </button>
        </div>
      </form>

      <div className="sf-mapping-list">
        <h3 className="sf-mapping-list-title">
          Saved Mappings <span className="sf-mapping-count">{mappings.length}</span>
        </h3>

        {loading ? (
          <p className="sf-mappings-empty">Loading mappings...</p>
        ) : mappings.length === 0 ? (
          <div className="sf-empty-state">
            <div className="sf-empty-icon">⌁</div>
            <h3 className="sf-empty-title">No custom mappings yet</h3>
            <p className="sf-empty-subtitle">
              Add a mapping above to teach SmartForm Saver a new field pattern.
            </p>
          </div>
        ) : (
          mappings.map((mapping) => (
            <article className="sf-mapping-card" key={mapping.id}>
              <div className="sf-mapping-card-content">
                <div className="sf-mapping-pattern">{mapping.pattern}</div>
                <div className="sf-mapping-meta">
                  <span className="sf-mapping-field">{getFieldLabel(mapping.semanticField)}</span>
                  {mapping.hostname && (
                    <span className="sf-mapping-hostname">{mapping.hostname}</span>
                  )}
                  {!mapping.hostname && (
                    <span className="sf-mapping-hostname">All websites</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="sf-btn sf-btn-danger sf-btn-small"
                onClick={() => void handleDelete(mapping.id)}
                aria-label={`Delete mapping ${mapping.pattern}`}
              >
                Delete
              </button>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
