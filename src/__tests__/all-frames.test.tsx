/**
 * SmartForm Saver — Multi-Frame (all_frames) & Aggregated FILL_FORM Tests
 */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import manifest from '../../public/manifest.json';
import { DEFAULT_PROFILE_ID, DEFAULT_SETTINGS } from '../shared/types';
import type { ExtensionMessage } from '../shared/types';
import { positionNearElement } from '../content/ui/shadow-container';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Manifest all_frames configuration', () => {
  it('enables all_frames without adding extra permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['storage', 'activeTab']);
    expect(manifest.content_scripts[0].all_frames).toBe(true);
  });
});

describe('Service Worker multi-frame registry and FILL_ACTIVE_TAB_FORM aggregation', () => {
  it('tracks frames, aggregates FILL_FORM counts across frames, and tolerates individual frame errors', async () => {
    vi.resetModules();

    const sendMessageTabs = vi.fn(
      (_tabId: number, _msg: ExtensionMessage, options?: { frameId?: number }) => {
        if (options?.frameId === 0) {
          return Promise.resolve({ success: true, data: { count: 1 } });
        }
        if (options?.frameId === 7) {
          return Promise.resolve({ success: true, data: { count: 3 } });
        }
        if (options?.frameId === 9) {
          return Promise.reject(new Error('Receiving end does not exist'));
        }
        if (options?.frameId === 11) {
          return Promise.resolve({ success: false, error: 'Autofill is disabled on this page.' });
        }
        return Promise.resolve({ success: true, data: { count: 0 } });
      },
    );

    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: { addListener: vi.fn() },
        onInstalled: { addListener: vi.fn() },
      },
      tabs: {
        sendMessage: sendMessageTabs,
        onRemoved: { addListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    });

    const sw = await import('../background/service-worker');

    await sw.handleMessage(
      { type: 'REGISTER_FRAME' },
      { tab: { id: 42 } as chrome.tabs.Tab, frameId: 7 },
    );
    await sw.handleMessage(
      { type: 'REGISTER_FRAME' },
      { tab: { id: 42 } as chrome.tabs.Tab, frameId: 9 },
    );
    await sw.handleMessage(
      { type: 'REGISTER_FRAME' },
      { tab: { id: 42 } as chrome.tabs.Tab, frameId: 11 },
    );

    expect(sw.getTabFrameIds(42)).toEqual([0, 7, 9, 11]);

    const res = await sw.handleMessage({
      type: 'FILL_ACTIVE_TAB_FORM',
      payload: { tabId: 42 },
    });
    expect(res).toEqual({ success: true, data: { count: 4 } });

    await sw.handleMessage(
      { type: 'UNREGISTER_FRAME' },
      { tab: { id: 42 } as chrome.tabs.Tab, frameId: 9 },
    );
    expect(sw.getTabFrameIds(42)).toEqual([0, 7, 11]);

    sw.clearTabFrames(42);
    expect(sw.getTabFrameIds(42)).toEqual([0]);
  });

  it('returns failure when all frames fail or are disabled', async () => {
    vi.resetModules();

    const sendMessageTabs = vi.fn().mockResolvedValue({
      success: false,
      error: 'Autofill is disabled on this page.',
    });

    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: { addListener: vi.fn() },
        onInstalled: { addListener: vi.fn() },
      },
      tabs: {
        sendMessage: sendMessageTabs,
        onRemoved: { addListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    });

    const sw = await import('../background/service-worker');
    const res = await sw.handleMessage({
      type: 'FILL_ACTIVE_TAB_FORM',
      payload: { tabId: 99 },
    });
    expect(res).toEqual({
      success: false,
      error: 'Autofill is disabled on this page.',
    });
  });
});

describe('Popup Fill Entire Form multi-frame status & iframe viewport clamping', () => {
  it('routes Fill Entire Form through FILL_ACTIVE_TAB_FORM and displays aggregated count', async () => {
    const sendMessage = vi.fn((message: ExtensionMessage, reply: (resp: unknown) => void) => {
      switch (message.type) {
        case 'GET_ALL_VALUES':
          reply({ success: true, data: [] });
          break;
        case 'GET_SETTINGS':
          reply({ success: true, data: { ...DEFAULT_SETTINGS } });
          break;
        case 'GET_PROFILES':
          reply({
            success: true,
            data: [{ id: DEFAULT_PROFILE_ID, name: 'Personal', isDefault: true, createdAt: 1, updatedAt: 1 }],
          });
          break;
        case 'FILL_ACTIVE_TAB_FORM':
          reply({ success: true, data: { count: 3 } });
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
        query: vi.fn().mockResolvedValue([{ id: 42 }]),
      },
    });

    const { App: PopupApp } = await import('../popup/App');
    render(<PopupApp />);

    fireEvent.click(screen.getByRole('button', { name: 'Fill Entire Form' }));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Successfully filled 3 fields.'),
    );
    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'FILL_ACTIVE_TAB_FORM', payload: { tabId: 42 } },
      expect.any(Function),
    );
  });

  it('clamps overlay coordinates inside compact iframe viewports', () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    const target = document.createElement('input');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({
      left: -20,
      top: -10,
      bottom: 2,
      right: 120,
      width: 140,
      height: 12,
      x: -20,
      y: -10,
      toJSON: () => ({}),
    });

    const overlay = document.createElement('div');
    vi.spyOn(overlay, 'getBoundingClientRect').mockReturnValue({
      left: -20,
      top: 6,
      bottom: 46,
      right: 180,
      width: 200,
      height: 40,
      x: -20,
      y: 6,
      toJSON: () => ({}),
    });

    positionNearElement(overlay, target);
    expect(overlay.style.left).toBe('8px');
    expect(overlay.style.top).toBe('8px');
  });
});
