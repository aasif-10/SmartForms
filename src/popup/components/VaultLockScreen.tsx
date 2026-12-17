import React, { useState } from 'react';
import { LockIcon } from './Icons';

interface VaultLockScreenProps {
  error: string | null;
  onUnlock: (passphrase: string) => Promise<boolean>;
  onClearError?: () => void;
}

export const VaultLockScreen: React.FC<VaultLockScreenProps> = ({
  error,
  onUnlock,
  onClearError,
}) => {
  const [passphrase, setPassphrase] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const displayError = localError ?? error;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) {
      setLocalError('Please enter your passphrase.');
      return;
    }

    setUnlocking(true);
    setLocalError(null);
    onClearError?.();

    const ok = await onUnlock(passphrase);
    if (ok) {
      setPassphrase('');
    }
    setUnlocking(false);
  };

  return (
    <form className="sf-vault-lock-screen" onSubmit={(e) => void handleSubmit(e)}>
      <div className="sf-vault-lock-icon" aria-hidden="true">
        <LockIcon size={24} />
      </div>
      <h2 className="sf-vault-lock-title">Vault Locked</h2>
      <p className="sf-vault-lock-subtitle">
        Enter your passphrase to decrypt and access your locally saved form values.
      </p>

      {displayError && (
        <div className="sf-form-error" role="alert">
          {displayError}
        </div>
      )}

      <div className="sf-form-group">
        <label className="sf-form-label" htmlFor="sf-vault-unlock-input">
          Passphrase
        </label>
        <input
          id="sf-vault-unlock-input"
          className="sf-form-input"
          type="password"
          value={passphrase}
          onChange={(e) => {
            setPassphrase(e.target.value);
            setLocalError(null);
            onClearError?.();
          }}
          placeholder="Enter passphrase..."
          autoFocus
          disabled={unlocking}
        />
      </div>

      <button
        type="submit"
        className="sf-btn sf-btn-primary sf-btn-block"
        disabled={unlocking || !passphrase}
      >
        {unlocking ? 'Unlocking...' : 'Unlock'}
      </button>
    </form>
  );
};
