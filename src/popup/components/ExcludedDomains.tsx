import React, { useState } from 'react';
import { normalizeHostname } from '../../shared/utils/excluded-domains';

interface Props {
  domains: string[];
  onSave: (domains: string[]) => Promise<boolean>;
}

export function ExcludedDomains({ domains, onSave }: Props) {
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(next: string[]): Promise<boolean> {
    setSaving(true);
    setMessage('');
    try {
      if (await onSave(next)) return true;
    } catch {
      // The extension context may have been invalidated while saving.
    } finally {
      setSaving(false);
    }
    setMessage('Could not save paused websites. Try again.');
    return false;
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const domain = normalizeHostname(input);
    if (!domain) {
      setMessage('Enter a hostname such as example.com.');
      return;
    }
    if (domains.includes(domain)) {
      setMessage('That hostname is already paused.');
      return;
    }
    if (await save([...domains, domain])) setInput('');
  }

  return (
    <section className="sf-settings-section" aria-labelledby="sf-excluded-domains-title">
      <h4 className="sf-settings-section-title" id="sf-excluded-domains-title">Paused websites</h4>
      <p className="sf-setting-description" id="sf-excluded-domain-hint">
        A hostname also covers its subdomains. Reload affected tabs after changing this list.
      </p>
      <form onSubmit={event => void add(event)} className="sf-form-group">
        <label className="sf-form-label" htmlFor="sf-excluded-domain">Website hostname</label>
        <input
          className="sf-form-input"
          id="sf-excluded-domain"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="example.com"
          aria-describedby="sf-excluded-domain-hint"
          value={input}
          onChange={event => { setInput(event.target.value); setMessage(''); }}
          disabled={saving}
        />
        <div className="sf-form-actions">
          <button type="submit" className="sf-btn sf-btn-secondary sf-btn-small" disabled={saving}>
            Add hostname
          </button>
        </div>
      </form>
      {message && <p role="status">{message}</p>}
      {domains.length > 0 && (
        <ul aria-label="Paused hostnames">
          {domains.map(domain => (
            <li key={domain} className="sf-setting-row">
              <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{domain}</span>
              <button
                type="button"
                className="sf-btn sf-btn-secondary sf-btn-small"
                aria-label={`Remove ${domain}`}
                disabled={saving}
                onClick={() => void save(domains.filter(hostname => hostname !== domain))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
