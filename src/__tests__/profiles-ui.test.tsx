/**
 * SmartForm Saver — Multi-Profile UI Component Tests
 */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROFILE_ID, DEFAULT_SETTINGS } from '../shared/types';
import type { ExtensionMessage, Profile, SavedValue } from '../shared/types';
import { ProfilesManager } from '../options/ProfilesManager';
import { AddValueForm } from '../popup/components/AddValueForm';
import { App as PopupApp } from '../popup/App';

const baseProfiles: Profile[] = [
  { id: DEFAULT_PROFILE_ID, name: 'Personal', isDefault: true, createdAt: 1, updatedAt: 1 },
  { id: 'academic', name: 'Academic', isDefault: false, createdAt: 1, updatedAt: 1 },
  { id: 'work', name: 'Work', isDefault: false, createdAt: 1, updatedAt: 1 },
];

const baseValues: SavedValue[] = [
  {
    id: 'v1',
    field: 'email',
    value: 'personal@example.com',
    profileId: DEFAULT_PROFILE_ID,
    createdAt: 1,
    updatedAt: 1,
    usageCount: 0,
  },
  {
    id: 'v2',
    field: 'email',
    value: 'work@company.com',
    profileId: 'work',
    createdAt: 2,
    updatedAt: 2,
    usageCount: 0,
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('ProfilesManager', () => {
  it('creates, renames, activates, and deletes profiles', async () => {
    const onCreateProfile = vi.fn().mockResolvedValue({
      id: 'p-new',
      name: 'Scholarships',
      isDefault: false,
      createdAt: 10,
      updatedAt: 10,
    });
    const onRenameProfile = vi.fn().mockResolvedValue(true);
    const onDeleteProfile = vi.fn().mockResolvedValue(true);
    const onSetActiveProfile = vi.fn().mockResolvedValue(true);
    const onValuesChanged = vi.fn().mockResolvedValue(undefined);

    render(
      <ProfilesManager
        profiles={baseProfiles}
        activeProfileId={DEFAULT_PROFILE_ID}
        values={baseValues}
        loading={false}
        error={null}
        onClearError={vi.fn()}
        onCreateProfile={onCreateProfile}
        onRenameProfile={onRenameProfile}
        onDeleteProfile={onDeleteProfile}
        onSetActiveProfile={onSetActiveProfile}
        onValuesChanged={onValuesChanged}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Delete Personal' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete Work' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Profile name'), {
      target: { value: 'Scholarships' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create profile' }));
    await waitFor(() => expect(onCreateProfile).toHaveBeenCalledWith('Scholarships'));

    fireEvent.click(screen.getByRole('button', { name: 'Rename Academic' }));
    fireEvent.change(screen.getByLabelText('Rename Academic'), {
      target: { value: 'University' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onRenameProfile).toHaveBeenCalledWith('academic', 'University'));

    fireEvent.click(screen.getByRole('button', { name: 'Delete Work' }));
    await waitFor(() => {
      expect(onDeleteProfile).toHaveBeenCalledWith('work');
      expect(onValuesChanged).toHaveBeenCalled();
    });
  });
});

describe('AddValueForm with profiles', () => {
  it('submits the selected profileId alongside field and value', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(
      <AddValueForm
        onSave={onSave}
        onCancel={vi.fn()}
        profiles={baseProfiles}
        activeProfileId="academic"
      />,
    );

    const profileSelect = screen.getByLabelText('Profile') as HTMLSelectElement;
    expect(profileSelect.value).toBe('academic');

    fireEvent.change(profileSelect, { target: { value: 'work' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'Ada Work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save field' }));

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith('full_name', 'Ada Work', undefined, 'work'),
    );
  });
});

describe('Popup App profile switcher and filtering', () => {
  beforeEach(() => {
    const sendMessage = vi.fn((message: ExtensionMessage, reply: (resp: unknown) => void) => {
      switch (message.type) {
        case 'GET_ALL_VALUES':
          reply({ success: true, data: baseValues });
          break;
        case 'GET_SETTINGS':
          reply({ success: true, data: { ...DEFAULT_SETTINGS } });
          break;
        case 'GET_PROFILES':
          reply({ success: true, data: baseProfiles });
          break;
        case 'SET_ACTIVE_PROFILE':
          reply({ success: true });
          break;
        default:
          reply({ success: true });
      }
    });

    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage,
        openOptionsPage: vi.fn(),
      },
      tabs: {
        query: vi.fn(),
        sendMessage: vi.fn(),
      },
    });
  });

  it('switches active profile and filters saved values by profile or shows all', async () => {
    render(<PopupApp />);

    await screen.findByText('personal@example.com');
    expect(screen.queryByText('work@company.com')).toBeNull();

    const selector = screen.getByLabelText('Active profile') as HTMLSelectElement;
    fireEvent.change(selector, { target: { value: 'work' } });

    await screen.findByText('work@company.com');
    expect(screen.queryByText('personal@example.com')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Showing: Work' }));
    expect(screen.getByText('personal@example.com')).toBeTruthy();
    expect(screen.getByText('work@company.com')).toBeTruthy();
  });
});
