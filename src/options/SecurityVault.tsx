import React, { useState } from 'react';
import type { VaultStatus } from '../shared/types';

interface SecurityVaultProps {
  status: VaultStatus;
  error: string | null;
  onClearError: () => void;
  onEnableLock: (passphrase: string) => Promise<boolean>;
  onDisableLock: (passphrase: string) => Promise<boolean>;
  onChangePassphrase: (currentPassphrase: string, nextPassphrase: string) => Promise<boolean>;
  onLockNow: () => Promise<boolean>;
  onUpdateAutoLock: (minutes: number) => Promise<boolean>;
}

export const SecurityVault: React.FC<SecurityVaultProps> = ({
  status,
  error,
  onClearError,
  onEnableLock,
  onDisableLock,
  onChangePassphrase,
  onLockNow,
  onUpdateAutoLock,
}) => {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [currentPassphrase, setCurrentPassphrase] = useState('');
  const [nextPassphrase, setNextPassphrase] = useState('');
  const [confirmNextPassphrase, setConfirmNextPassphrase] = useState('');
  const [disablePassphrase, setDisablePassphrase] = useState('');
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  const displayError = localError ?? error;

  const resetMessages = () => {
    setLocalError(null);
    setMessage('');
    onClearError();
  };

  const handleEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (passphrase.length < 4) {
      setLocalError('Passphrase must be at least 4 characters.');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setLocalError('Passphrases do not match.');
      return;
    }

    setSaving(true);
    const ok = await onEnableLock(passphrase);
    if (ok) {
      setPassphrase('');
      setConfirmPassphrase('');
      setMessage('Local AES-GCM passphrase lock enabled.');
    }
    setSaving(false);
  };

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (nextPassphrase.length < 4) {
      setLocalError('New passphrase must be at least 4 characters.');
      return;
    }
    if (nextPassphrase !== confirmNextPassphrase) {
      setLocalError('New passphrases do not match.');
      return;
    }

    setSaving(true);
    const ok = await onChangePassphrase(currentPassphrase, nextPassphrase);
    if (ok) {
      setCurrentPassphrase('');
      setNextPassphrase('');
      setConfirmNextPassphrase('');
      setMessage('Passphrase updated.');
    }
    setSaving(false);
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!disablePassphrase) {
      setLocalError('Enter your current passphrase to disable lock.');
      return;
    }

    setSaving(true);
    const ok = await onDisableLock(disablePassphrase);
    if (ok) {
      setDisablePassphrase('');
      setMessage('Passphrase lock disabled.');
    }
    setSaving(false);
  };

  return (
    <div className="sf-options-section sf-security-vault">
      <h2 className="sf-section-heading">Passphrase Lock & Local Encryption</h2>
      <p className="sf-mappings-description">
        Protect saved form values at rest using local AES-GCM encryption (PBKDF2 via Web Crypto API).
        Your passphrase never leaves this device.
      </p>

      {displayError && <div className="sf-form-error" role="alert">{displayError}</div>}
      {message && <div className="sf-mapping-success" role="status">{message}</div>}

      {!status.lockEnabled ? (
        <form className="sf-mapping-form" onSubmit={(e) => void handleEnable(e)}>
          <h3 className="sf-mapping-form-title">Enable Passphrase Lock</h3>

          <div className="sf-form-group">
            <label className="sf-form-label" htmlFor="sf-enable-passphrase">
              Passphrase
            </label>
            <input
              id="sf-enable-passphrase"
              className="sf-form-input"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Minimum 4 characters"
              disabled={saving}
            />
          </div>

          <div className="sf-form-group">
            <label className="sf-form-label" htmlFor="sf-enable-passphrase-confirm">
              Confirm passphrase
            </label>
            <input
              id="sf-enable-passphrase-confirm"
              className="sf-form-input"
              type="password"
              value={confirmPassphrase}
              onChange={(e) => setConfirmPassphrase(e.target.value)}
              placeholder="Re-enter passphrase"
              disabled={saving}
            />
          </div>

          <button type="submit" className="sf-btn sf-btn-primary" disabled={saving}>
            {saving ? 'Encrypting...' : 'Enable passphrase lock'}
          </button>
        </form>
      ) : (
        <>
          <div className="sf-mapping-form">
            <h3 className="sf-mapping-form-title">Vault Controls</h3>
            <div className="sf-form-group">
              <label className="sf-form-label" htmlFor="sf-autolock-select">
                Auto-lock after inactivity
              </label>
              <select
                id="sf-autolock-select"
                className="sf-form-select"
                value={status.autoLockMinutes}
                onChange={(e) => {
                  resetMessages();
                  void onUpdateAutoLock(Number(e.target.value));
                }}
                disabled={saving}
              >
                <option value={5}>5 minutes</option>
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value={0}>Only on manual lock or browser close</option>
              </select>
            </div>
            <button
              type="button"
              className="sf-btn sf-btn-secondary"
              onClick={() => void onLockNow()}
              disabled={saving}
            >
              Lock vault now
            </button>
          </div>

          <form className="sf-mapping-form" onSubmit={(e) => void handleChange(e)}>
            <h3 className="sf-mapping-form-title">Change Passphrase</h3>
            <div className="sf-form-group">
              <label className="sf-form-label" htmlFor="sf-change-current">
                Current passphrase
              </label>
              <input
                id="sf-change-current"
                className="sf-form-input"
                type="password"
                value={currentPassphrase}
                onChange={(e) => setCurrentPassphrase(e.target.value)}
                disabled={saving}
              />
            </div>
            <div className="sf-form-group">
              <label className="sf-form-label" htmlFor="sf-change-next">
                New passphrase
              </label>
              <input
                id="sf-change-next"
                className="sf-form-input"
                type="password"
                value={nextPassphrase}
                onChange={(e) => setNextPassphrase(e.target.value)}
                disabled={saving}
              />
            </div>
            <div className="sf-form-group">
              <label className="sf-form-label" htmlFor="sf-change-confirm">
                Confirm new passphrase
              </label>
              <input
                id="sf-change-confirm"
                className="sf-form-input"
                type="password"
                value={confirmNextPassphrase}
                onChange={(e) => setConfirmNextPassphrase(e.target.value)}
                disabled={saving}
              />
            </div>
            <button type="submit" className="sf-btn sf-btn-primary" disabled={saving}>
              Update passphrase
            </button>
          </form>

          <form className="sf-mapping-form" onSubmit={(e) => void handleDisable(e)}>
            <h3 className="sf-mapping-form-title">Disable Passphrase Lock</h3>
            <div className="sf-form-group">
              <label className="sf-form-label" htmlFor="sf-disable-passphrase">
                Current passphrase
              </label>
              <input
                id="sf-disable-passphrase"
                className="sf-form-input"
                type="password"
                value={disablePassphrase}
                onChange={(e) => setDisablePassphrase(e.target.value)}
                placeholder="Verify passphrase to decrypt & disable lock"
                disabled={saving}
              />
            </div>
            <button type="submit" className="sf-btn sf-btn-danger" disabled={saving}>
              Disable passphrase lock
            </button>
          </form>
        </>
      )}
    </div>
  );
};
