import React, { useRef, useState } from 'react';
import type { ExportData } from '../../shared/types';
import { ConfirmDialog } from './ConfirmDialog';
import { ExportIcon, ImportIcon, TrashIcon } from './Icons';

interface ImportExportProps {
  onExport: () => Promise<ExportData | null>;
  onImport: (data: ExportData, strategy: 'merge' | 'replace') => Promise<{ imported: number; skipped: number } | null>;
  onClearAll: () => Promise<boolean>;
}

type ImportStrategy = 'merge' | 'replace';

export const ImportExport: React.FC<ImportExportProps> = ({ onExport, onImport, onClearAll }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<'success' | 'error'>('success');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [strategy, setStrategy] = useState<ImportStrategy>('merge');
  const [pendingReplace, setPendingReplace] = useState<ExportData | null>(null);

  const handleExport = async () => {
    setStatus(null);
    const data = await onExport();
    if (data) {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smartform-backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`Exported ${data.values.length} saved values`);
      setStatusType('success');
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const runImport = async (data: ExportData, chosen: ImportStrategy) => {
    try {
      const result = await onImport(data, chosen);
      if (result) {
        setStatus(`Imported ${result.imported} values (${result.skipped} skipped)`);
        setStatusType('success');
      } else {
        setStatus('Import failed. No data was changed.');
        setStatusType('error');
      }
    } catch {
      setStatus('Import failed. No data was changed.');
      setStatusType('error');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatus(null);

    try {
      const text = await file.text();
      const data = JSON.parse(text) as ExportData;

      // Basic validation
      if (!data || typeof data !== 'object' || !Array.isArray(data.values)) {
        setStatus('Invalid backup file. No data was changed.');
        setStatusType('error');
        return;
      }

      if (strategy === 'replace') {
        // Nothing is written until the user confirms: replacing deletes current data.
        setPendingReplace(data);
        return;
      }

      await runImport(data, 'merge');
    } catch {
      setStatus('Invalid backup file. Please check the file format.');
      setStatusType('error');
    } finally {
      // Reset file input, so the same file can be chosen again after a cancel.
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleReplaceConfirmed = async () => {
    const data = pendingReplace;
    setPendingReplace(null);
    if (data) {
      await runImport(data, 'replace');
    }
  };

  const handleReplaceCancelled = () => {
    setPendingReplace(null);
    setStatus('Import cancelled. No data was changed.');
    setStatusType('success');
  };

  const handleClearAll = async () => {
    const success = await onClearAll();
    if (success) {
      setStatus('All data cleared');
      setStatusType('success');
    }
    setShowClearConfirm(false);
  };

  return (
    <div className="sf-import-export">
      <h4 className="sf-settings-section-title">Data Management</h4>

      <div className="sf-ie-actions">
        <button className="sf-btn sf-btn-secondary sf-btn-block" onClick={handleExport} id="sf-export-btn">
          <ExportIcon size={14} />
          <span>Export data</span>
        </button>

        <button className="sf-btn sf-btn-secondary sf-btn-block" onClick={handleImportClick} id="sf-import-btn">
          <ImportIcon size={14} />
          <span>Import data</span>
        </button>

        <fieldset className="sf-ie-strategy">
          <legend className="sf-ie-strategy-title">When importing</legend>
          <label className="sf-ie-option">
            <input
              type="radio"
              name="sf-import-strategy"
              value="merge"
              checked={strategy === 'merge'}
              onChange={() => setStrategy('merge')}
            />
            <span className="sf-ie-option-text">
              <span className="sf-ie-option-label">Merge with existing data</span>
              <span className="sf-ie-option-hint">Keep your data and add what the backup has.</span>
            </span>
          </label>
          <label className="sf-ie-option">
            <input
              type="radio"
              name="sf-import-strategy"
              value="replace"
              checked={strategy === 'replace'}
              onChange={() => setStrategy('replace')}
            />
            <span className="sf-ie-option-text">
              <span className="sf-ie-option-label">Replace all existing data</span>
              <span className="sf-ie-option-hint">Delete your data and use the backup instead.</span>
            </span>
          </label>
        </fieldset>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={handleFileChange}
          aria-label="Import data file"
        />

        {!showClearConfirm ? (
          <button
            className="sf-btn sf-btn-danger sf-btn-block"
            onClick={() => setShowClearConfirm(true)}
            id="sf-clear-btn"
          >
            <TrashIcon size={14} />
            <span>Clear all data</span>
          </button>
        ) : (
          <div className="sf-clear-confirm">
            <p className="sf-clear-warning">This will permanently delete all saved information. Are you sure?</p>
            <div className="sf-clear-actions">
              <button className="sf-btn sf-btn-danger" onClick={handleClearAll}>
                Yes, delete all
              </button>
              <button className="sf-btn sf-btn-secondary" onClick={() => setShowClearConfirm(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {status && (
        <div className={`sf-ie-status sf-ie-status-${statusType}`} role="alert">
          {status}
        </div>
      )}

      {pendingReplace && (
        <ConfirmDialog
          title="Replace all data?"
          message="Your saved values, profiles and mappings will be deleted and replaced with the backup. This cannot be undone."
          confirmLabel="Replace all data"
          cancelLabel="Cancel"
          variant="danger"
          onConfirm={handleReplaceConfirmed}
          onCancel={handleReplaceCancelled}
        />
      )}
    </div>
  );
};
