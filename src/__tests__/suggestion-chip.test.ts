import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SavedValue } from '../shared/types';
import {
  showSuggestion,
  hideAllSuggestions,
  hasOpenSuggestionDropdown,
  openSuggestionDropdown,
} from '../content/ui/suggestion-chip';
import { getShadowContainer, destroyShadowContainer } from '../content/ui/shadow-container';

function makeValue(id: string, value: string): SavedValue {
  return { id, field: 'email', value, createdAt: 0, updatedAt: 0, usageCount: 0 };
}

const values = [
  makeValue('1', 'a@example.com'),
  makeValue('2', 'b@example.com'),
  makeValue('3', 'c@example.com'),
];

let input: HTMLInputElement;
let onAccept: ReturnType<typeof vi.fn<(value: SavedValue) => void>>;
let onDismiss: ReturnType<typeof vi.fn<() => void>>;

const shadow = () => getShadowContainer();
const chip = () => shadow().querySelector<HTMLElement>('.sf-suggestion');
const dropdown = () => shadow().querySelector<HTMLElement>('.sf-multi-dropdown');
const items = () => Array.from(shadow().querySelectorAll<HTMLElement>('.sf-multi-item'));
const focused = () => shadow().activeElement;
const press = (el: Element, key: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

/** Show the chip and open its dropdown by clicking the "+N more" button. */
function openDropdown(): void {
  showSuggestion(input, values, 'Email', false, onAccept, onDismiss);
  shadow().querySelector<HTMLElement>('.sf-suggestion-multi')!.click();
}

beforeEach(() => {
  vi.useFakeTimers();
  input = document.createElement('input');
  document.body.appendChild(input);
  onAccept = vi.fn<(value: SavedValue) => void>();
  onDismiss = vi.fn<() => void>();
});

afterEach(() => {
  hideAllSuggestions();
  destroyShadowContainer();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('multi-value dropdown keyboard navigation', () => {
  it('focuses the first option when the dropdown opens', () => {
    openDropdown();
    expect(dropdown()).not.toBeNull();
    expect(focused()).toBe(items()[0]);
  });

  it('ArrowDown and ArrowUp move focus between options and wrap around', () => {
    openDropdown();
    const [first, second, third] = items();

    press(first, 'ArrowDown');
    expect(focused()).toBe(second);
    press(second, 'ArrowDown');
    expect(focused()).toBe(third);
    press(third, 'ArrowDown');
    expect(focused()).toBe(first);
    press(first, 'ArrowUp');
    expect(focused()).toBe(third);
  });

  it('marks only the focused option as aria-selected', () => {
    openDropdown();
    const [first, second] = items();
    expect(first.getAttribute('aria-selected')).toBe('true');

    press(first, 'ArrowDown');
    expect(first.getAttribute('aria-selected')).toBe('false');
    expect(second.getAttribute('aria-selected')).toBe('true');
  });

  it('Enter accepts the focused option and closes the dropdown', () => {
    openDropdown();
    press(items()[0], 'ArrowDown');
    press(items()[1], 'Enter');

    expect(onAccept).toHaveBeenCalledWith(values[1]);
    expect(dropdown()).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('Escape closes the dropdown and returns focus to the input', () => {
    openDropdown();
    press(items()[0], 'Escape');

    expect(dropdown()).toBeNull();
    expect(chip()).not.toBeNull();
    expect(document.activeElement).toBe(input);
    expect(hasOpenSuggestionDropdown(input)).toBe(false);
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('Escape leaves exactly one chip when focusing the input re-runs showSuggestion', () => {
    // Same as autofill.ts, whose focus handler calls showSuggestion again
    input.addEventListener('focus', () =>
      showSuggestion(input, values, 'Email', false, onAccept, onDismiss)
    );
    openDropdown();
    press(items()[0], 'Escape');

    expect(shadow().querySelectorAll('.sf-suggestion')).toHaveLength(1);
    expect(document.activeElement).toBe(input);
  });

  it('removes the document click listener when the dropdown closes', () => {
    const removeSpy = vi.spyOn(document, 'removeEventListener');
    openDropdown();
    press(items()[0], 'Escape');

    expect(removeSpy).toHaveBeenCalledWith('click', expect.any(Function));
    removeSpy.mockRestore();
  });

  it('closes the dropdown on an outside click', () => {
    openDropdown();
    document.body.click();
    expect(dropdown()).toBeNull();
  });

  it('closes the dropdown when the chip is dismissed with ✕', () => {
    openDropdown();
    shadow().querySelector<HTMLElement>('.sf-suggestion-dismiss')!.click();

    expect(dropdown()).toBeNull();
    expect(hasOpenSuggestionDropdown(input)).toBe(false);
  });

  it('ArrowDown on the chip opens the dropdown', () => {
    showSuggestion(input, values, 'Email', false, onAccept, onDismiss);
    press(chip()!, 'ArrowDown');

    expect(dropdown()).not.toBeNull();
    expect(focused()).toBe(items()[0]);
  });

  it('openSuggestionDropdown opens the list from the input and focuses the first option', () => {
    showSuggestion(input, values, 'Email', false, onAccept, onDismiss);
    input.focus();

    expect(openSuggestionDropdown(input)).toBe(true);
    expect(dropdown()).not.toBeNull();
    expect(focused()).toBe(items()[0]);
  });

  it('openSuggestionDropdown returns false when there is only one saved value', () => {
    showSuggestion(input, [values[0]], 'Email', false, onAccept, onDismiss);
    expect(openSuggestionDropdown(input)).toBe(false);
    expect(dropdown()).toBeNull();
  });

  it('can reopen the dropdown after Escape', () => {
    openDropdown();
    press(items()[0], 'Escape');
    expect(openSuggestionDropdown(input)).toBe(true);
    expect(focused()).toBe(items()[0]);
  });

  it('pressing the mouse on the chip does not steal focus from the input', () => {
    showSuggestion(input, values, 'Email', false, onAccept, onDismiss);
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    shadow().querySelector('.sf-suggestion-multi')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('autofill field behaviour', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the suggestion again after the field is emptied', async () => {
    vi.stubGlobal('chrome', {
      runtime: {
        lastError: undefined,
        sendMessage: (_msg: unknown, reply: (res: object) => void) =>
          reply({ success: true, data: values }),
      },
    });
    const { processFieldForAutofill } = await import('../content/autofill');

    input.type = 'email';
    input.setAttribute('autocomplete', 'email');
    await processFieldForAutofill(input, [], 'localhost');

    input.focus();
    expect(chip()).not.toBeNull();

    // Pick a value: the chip goes away
    chip()!.click();
    vi.advanceTimersByTime(200);
    expect(input.value).toBe('a@example.com');
    expect(chip()).toBeNull();

    // Backspace everything: the chip comes back
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(chip()).not.toBeNull();
  });
});
