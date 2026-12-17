/**
 * SmartForm Saver — Complex Controls Tests
 *
 * Tests radio groups, smart <select> matching, ARIA radiogroup/listbox/combobox
 * detection, autofill, and save prompt behavior.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionMessage, SavedValue } from '../shared/types';
import {
  applyControlValue,
  findMatchingSelectOption,
  getControlValue,
  scoreOptionMatch,
  setControlValue,
} from '../content/control-utils';
import { detectFields, extractFieldMetadata } from '../content/field-detector';
import { fillEntireForm, processFieldForAutofill, cleanupField } from '../content/autofill';
import { attachSavePrompt, detachSavePrompt } from '../content/save-prompt';
import { destroyShadowContainer } from '../content/ui/shadow-container';

describe('scoreOptionMatch & findMatchingSelectOption', () => {
  it('matches Male without false-matching Female', () => {
    const select = document.createElement('select');
    select.innerHTML = `
      <option value="">Choose gender</option>
      <option value="F">Female</option>
      <option value="M">Male</option>
    `;

    const matched = findMatchingSelectOption(select, 'Male');
    expect(matched?.value).toBe('M');

    const female = findMatchingSelectOption(select, 'female');
    expect(female?.value).toBe('F');

    expect(scoreOptionMatch('F', 'Female', 'Male')).toBe(0);
  });

  it('ignores placeholder options when reading select value', () => {
    const select = document.createElement('select');
    select.innerHTML = `
      <option value="">Select...</option>
      <option value="IN">India</option>
    `;
    expect(getControlValue(select)).toBe('');

    setControlValue(select, 'india');
    expect(select.value).toBe('IN');
    expect(getControlValue(select)).toBe('India');
  });
});

describe('Radio group and ARIA field detection', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', { escape: (s: string) => s });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('deduplicates native radio groups and resolves fieldset legend label', () => {
    document.body.innerHTML = `
      <form>
        <fieldset>
          <legend>Gender</legend>
          <label><input type="radio" name="gender" value="M" style="position: fixed" /> Male</label>
          <label><input type="radio" name="gender" value="F" style="position: fixed" /> Female</label>
        </fieldset>
      </form>
    `;

    const fields = detectFields();
    expect(fields).toHaveLength(1);
    const meta = extractFieldMetadata(fields[0]);
    expect(meta.label).toBe('Gender');
  });

  it('detects ARIA radiogroup and skips controlled popup listbox duplicates', () => {
    document.body.innerHTML = `
      <div role="listitem">
        <div role="heading">Blood Group</div>
        <div role="radiogroup" style="position: fixed">
          <div role="radio" aria-checked="false" data-value="O+" style="position: fixed">O+</div>
          <div role="radio" aria-checked="false" data-value="A+" style="position: fixed">A+</div>
        </div>
      </div>
      <div>
        <label for="country-cb">Country</label>
        <div id="country-cb" role="combobox" aria-controls="country-menu" style="position: fixed">Choose</div>
        <div id="country-menu" role="listbox" style="position: fixed">
          <div role="option" data-value="India">India</div>
        </div>
      </div>
    `;

    const fields = detectFields();
    expect(fields).toHaveLength(2);
    expect(fields[0].getAttribute('role')).toBe('radiogroup');
    expect(extractFieldMetadata(fields[0]).label).toBe('Blood Group');
    expect(fields[1].id).toBe('country-cb');
    expect(extractFieldMetadata(fields[1]).label).toBe('Country');
  });

  it('excludes sensitive radio groups based on legend/question text', () => {
    document.body.innerHTML = `
      <fieldset>
        <legend>Security Question</legend>
        <label><input type="radio" name="sec_q" value="pet" style="position: fixed" /> Pet</label>
        <label><input type="radio" name="sec_q" value="city" style="position: fixed" /> City</label>
      </fieldset>
    `;

    const fields = detectFields();
    expect(fields).toHaveLength(0);
  });
});

describe('Autofill & Save Prompt for radio, select, and ARIA controls', () => {
  const savedStore: Record<string, SavedValue[]> = {
    gender: [
      {
        id: 'sv-gender',
        field: 'gender',
        value: 'Male',
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ],
    blood_group: [
      {
        id: 'sv-blood',
        field: 'blood_group',
        value: 'O+',
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ],
    country: [
      {
        id: 'sv-country',
        field: 'country',
        value: 'India',
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ],
    department: [
      {
        id: 'sv-dept',
        field: 'department',
        value: 'Computer Science',
        createdAt: 1,
        updatedAt: 1,
        usageCount: 0,
      },
    ],
  };

  let sendMessageMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { escape: (s: string) => s });
    sendMessageMock = vi.fn((message: ExtensionMessage, reply: (res: unknown) => void) => {
      if (message.type === 'GET_VALUES_FOR_FIELD') {
        const field = (message.payload as { field: string }).field;
        reply({ success: true, data: savedStore[field] ?? [] });
        return;
      }
      reply({ success: true });
    });
    vi.stubGlobal('chrome', {
      runtime: { sendMessage: sendMessageMock },
    });
  });

  afterEach(() => {
    destroyShadowContainer();
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('fills native radio group, smart select, ARIA radiogroup, and Google Forms listbox via fillEntireForm', async () => {
    document.body.innerHTML = `
      <form>
        <fieldset>
          <legend>Gender</legend>
          <label><input type="radio" name="gender" value="F" style="position: fixed" /> Female</label>
          <label><input type="radio" name="gender" value="M" style="position: fixed" /> Male</label>
        </fieldset>

        <label for="country">Country</label>
        <select id="country" style="position: fixed">
          <option value="">Select country</option>
          <option value="US">United States</option>
          <option value="IN">India</option>
        </select>

        <div role="listitem">
          <div role="heading">Blood Group</div>
          <div role="radiogroup" id="bg-group" style="position: fixed">
            <div role="radio" aria-checked="false" data-value="A+">A+</div>
            <div role="radio" aria-checked="false" data-value="O+">O+</div>
          </div>
        </div>

        <div role="listitem">
          <div role="heading">Department</div>
          <div role="listbox" id="dept-box" style="position: fixed">
            <div role="option" data-value="" aria-selected="true">Choose</div>
            <div role="option" data-value="ECE" aria-selected="false">Electronics</div>
            <div role="option" data-value="CSE" aria-selected="false">Computer Science</div>
          </div>
        </div>
      </form>
    `;

    const filled = await fillEntireForm([], 'example.test', 0.85);
    expect(filled).toBe(4);

    const maleRadio = document.querySelector<HTMLInputElement>('input[value="M"]')!;
    expect(maleRadio.checked).toBe(true);

    const select = document.querySelector<HTMLSelectElement>('#country')!;
    expect(select.value).toBe('IN');

    const bgSelected = document.querySelector('#bg-group [role="radio"][aria-checked="true"]');
    expect(bgSelected?.getAttribute('data-value')).toBe('O+');

    const deptSelected = document.querySelector('#dept-box [role="option"][aria-selected="true"]');
    expect(deptSelected?.textContent).toBe('Computer Science');
  });

  it('supports async lazy-mounted ARIA combobox popup options', async () => {
    document.body.innerHTML = `
      <div>
        <label for="lazy-cb">Country</label>
        <div id="lazy-cb" role="combobox" aria-expanded="false" style="position: fixed">Select...</div>
      </div>
    `;

    const cb = document.querySelector<HTMLElement>('#lazy-cb')!;
    cb.addEventListener('click', () => {
      cb.setAttribute('aria-expanded', 'true');
      setTimeout(() => {
        const menu = document.createElement('div');
        menu.id = 'lazy-menu';
        menu.setAttribute('role', 'listbox');
        const opt = document.createElement('div');
        opt.setAttribute('role', 'option');
        opt.setAttribute('data-value', 'IN');
        opt.textContent = 'India';
        opt.addEventListener('click', () => {
          opt.setAttribute('aria-selected', 'true');
          cb.textContent = 'India';
        });
        menu.appendChild(opt);
        document.body.appendChild(menu);
        cb.setAttribute('aria-controls', 'lazy-menu');
      }, 20);
    });

    const applyPromise = applyControlValue(cb, 'India');
    await vi.advanceTimersByTimeAsync(70);
    expect(await applyPromise).toBe(true);
    expect(cb.textContent).toBe('India');
  });

  it('shows suggestion chip on focusin for ARIA radiogroup and applies selected option', async () => {
    document.body.innerHTML = `
      <div role="listitem">
        <div role="heading">Blood Group</div>
        <div role="radiogroup" id="bg-rg" style="position: fixed">
          <div role="radio" tabindex="0" aria-checked="false" data-value="O+" style="position: fixed">O+</div>
          <div role="radio" tabindex="0" aria-checked="false" data-value="B+" style="position: fixed">B+</div>
        </div>
      </div>
    `;

    const rg = document.querySelector<HTMLElement>('#bg-rg')!;
    const firstRadio = rg.querySelector<HTMLElement>('[role="radio"]')!;

    await processFieldForAutofill(rg, [], 'example.test');
    firstRadio.focus();
    firstRadio.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    const chip = document
      .querySelector('#smartform-saver-shadow-host')
      ?.shadowRoot?.querySelector<HTMLElement>('.sf-suggestion');
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toContain('O+');

    chip?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(firstRadio.getAttribute('aria-checked')).toBe('true');

    cleanupField(rg);
  });

  it('triggers save prompt when selecting a radio group or smart select option', async () => {
    document.body.innerHTML = `
      <form>
        <fieldset>
          <legend>Gender</legend>
          <label><input type="radio" name="gender_save" value="NB" style="position: fixed" /> Non-binary</label>
          <label><input type="radio" name="gender_save" value="M" style="position: fixed" /> Male</label>
        </fieldset>
      </form>
    `;

    const firstRadio = document.querySelector<HTMLInputElement>('input[value="NB"]')!;
    attachSavePrompt(firstRadio, [], 'example.test');

    firstRadio.checked = true;
    firstRadio.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(500);

    const dialog = document
      .querySelector('#smartform-saver-shadow-host')
      ?.shadowRoot?.querySelector<HTMLElement>('.sf-save-dialog');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Non-binary');

    detachSavePrompt(firstRadio);
  });
});
