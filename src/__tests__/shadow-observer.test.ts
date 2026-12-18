/**
 * SmartForm Saver — Open Shadow DOM, Attribute Reveal, Incremental Observer & SPA Tests
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  detectFields,
  extractFieldMetadata,
  getSiblingFieldLabels,
  invalidateSiblingLabelCache,
} from '../content/field-detector';
import { startObserving, stopObserving } from '../content/observer';

describe('Open Shadow DOM detection & sibling label caching', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', { escape: (s: string) => s });
    invalidateSiblingLabelCache();
  });

  afterEach(() => {
    stopObserving();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('detects fields inside nested open Shadow DOM roots and resolves shadow labels', () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const label = document.createElement('label');
    label.setAttribute('for', 'shadow-email');
    label.textContent = 'Work Email';
    const input = document.createElement('input');
    input.type = 'email';
    input.id = 'shadow-email';
    input.style.position = 'fixed';
    shadow.append(label, input);

    const nestedHost = document.createElement('div');
    const nestedShadow = nestedHost.attachShadow({ mode: 'open' });
    const nestedInput = document.createElement('input');
    nestedInput.type = 'text';
    nestedInput.setAttribute('aria-label', 'Department');
    nestedInput.style.position = 'fixed';
    nestedShadow.appendChild(nestedInput);
    shadow.appendChild(nestedHost);

    // SmartForms' own shadow host must always be ignored
    const ownHost = document.createElement('div');
    ownHost.id = 'smartform-saver-shadow-host';
    const ownShadow = ownHost.attachShadow({ mode: 'open' });
    const ownInput = document.createElement('input');
    ownInput.style.position = 'fixed';
    ownShadow.appendChild(ownInput);

    document.body.append(host, ownHost);

    const detected = detectFields();
    expect(detected).toEqual([input, nestedInput]);
    expect(extractFieldMetadata(input).label).toBe('Work Email');
  });

  it('caches sibling field labels per form and refreshes after invalidation', () => {
    document.body.innerHTML = `
      <form id="f1">
        <label for="a">First Name</label><input id="a" style="position: fixed" />
        <label for="b">Last Name</label><input id="b" style="position: fixed" />
      </form>
    `;

    const first = document.querySelector<HTMLElement>('#a')!;
    const second = document.querySelector<HTMLElement>('#b')!;

    expect(getSiblingFieldLabels(first)).toEqual(['Last Name']);
    expect(getSiblingFieldLabels(second)).toEqual(['First Name']);

    // Add a third field; cached until invalidated
    const thirdLabel = document.createElement('label');
    thirdLabel.setAttribute('for', 'c');
    thirdLabel.textContent = 'Email';
    const thirdInput = document.createElement('input');
    thirdInput.id = 'c';
    thirdInput.style.position = 'fixed';
    document.querySelector('#f1')!.append(thirdLabel, thirdInput);

    expect(getSiblingFieldLabels(first)).toEqual(['Last Name']);

    invalidateSiblingLabelCache();
    expect(getSiblingFieldLabels(first)).toEqual(['Last Name', 'Email']);
  });
});

describe('Incremental observer, attribute reveals, Shadow DOM mutations, and SPA navigation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { escape: (s: string) => s });
  });

  afterEach(() => {
    stopObserving();
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('detects fields revealed via hidden/style attribute changes without duplicates', async () => {
    document.body.innerHTML = `
      <input id="visible-1" style="position: fixed" />
      <input id="hidden-1" hidden style="position: fixed" />
    `;

    const callback = vi.fn();
    startObserving(callback);

    const hiddenInput = document.querySelector<HTMLInputElement>('#hidden-1')!;
    hiddenInput.removeAttribute('hidden');

    await vi.advanceTimersByTimeAsync(250);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith([hiddenInput]);

    // Subsequent unrelated class change on already-processed field should not re-emit it
    hiddenInput.className = 'active';
    await vi.advanceTimersByTimeAsync(250);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('observes mutations inside dynamically added open Shadow DOM hosts', async () => {
    const callback = vi.fn();
    startObserving(callback);

    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);

    await vi.advanceTimersByTimeAsync(250);
    expect(callback).not.toHaveBeenCalled();

    const shadowInput = document.createElement('input');
    shadowInput.type = 'text';
    shadowInput.style.position = 'fixed';
    shadow.appendChild(shadowInput);

    await vi.advanceTimersByTimeAsync(250);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith([shadowInput]);
  });

  it('rescans on SPA pushState navigation and restores history methods on stopObserving', async () => {
    const origPushState = window.history.pushState;
    const callback = vi.fn();
    startObserving(callback);

    // Mutate after start, then navigate via pushState
    window.history.pushState({}, '', '/next-step');
    const stepInput = document.createElement('input');
    stepInput.id = 'step-2-field';
    stepInput.style.position = 'fixed';
    document.body.appendChild(stepInput);

    await vi.advanceTimersByTimeAsync(250);
    expect(callback).toHaveBeenCalledWith([stepInput]);

    stopObserving();
    expect(window.history.pushState).toBe(origPushState);
  });
});
