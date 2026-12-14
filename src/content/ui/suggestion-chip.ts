/**
 * SmartForm Saver — Suggestion Chip
 *
 * Renders autofill suggestions near form fields.
 * Supports single-value and multi-value display.
 * Keyboard: Tab/Enter to accept, Escape to dismiss, and
 * ArrowDown/ArrowUp to move through the multi-value dropdown.
 */

import type { SavedValue } from '../../shared/types';
import { getShadowContainer, positionNearElement, removeFromShadow } from './shadow-container';
import { logger } from '../../shared/utils/logger';

/** Track active suggestions to prevent duplicates. */
const activeSuggestions = new Map<HTMLElement, HTMLElement>();

/** Only one multi-value dropdown can be open at a time. */
let openDropdown: { field: HTMLElement; element: HTMLElement } | null = null;

/**
 * Show an autofill suggestion near a form field.
 */
export function showSuggestion(
  targetField: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  savedValues: SavedValue[],
  fieldLabel: string,
  isInferred: boolean,
  onAccept: (value: SavedValue) => void,
  onDismiss: () => void
): void {
  // Remove existing suggestion for this field
  hideSuggestion(targetField);

  if (savedValues.length === 0) return;

  const shadow = getShadowContainer();
  const primaryValue = savedValues[0];

  const chip = document.createElement('div');
  chip.className = 'sf-overlay sf-suggestion';
  chip.setAttribute('role', 'tooltip');
  chip.setAttribute('aria-label', `Saved value for ${fieldLabel}: ${primaryValue.value}`);
  chip.tabIndex = 0;

  const iconDiv = document.createElement('div');
  iconDiv.className = 'sf-suggestion-icon';
  iconDiv.textContent = '⚡';

  const contentDiv = document.createElement('div');
  contentDiv.className = 'sf-suggestion-content';

  const labelDiv = document.createElement('div');
  labelDiv.className = 'sf-suggestion-label';
  labelDiv.textContent = fieldLabel;

  const valueDiv = document.createElement('div');
  valueDiv.className = 'sf-suggestion-value';
  valueDiv.textContent = primaryValue.value;

  contentDiv.appendChild(labelDiv);
  contentDiv.appendChild(valueDiv);

  if (isInferred) {
    const inferredDiv = document.createElement('div');
    inferredDiv.className = 'sf-suggestion-inferred';
    inferredDiv.textContent = '⚠ Inferred value';
    contentDiv.appendChild(inferredDiv);
  }

  const hasMore = savedValues.length > 1;
  if (hasMore) {
    const multiBtn = document.createElement('button');
    multiBtn.className = 'sf-suggestion-multi';
    multiBtn.title = 'See more options';
    multiBtn.textContent = `+${savedValues.length - 1} more ▼`;
    contentDiv.appendChild(multiBtn);
  }

  const dismissBtn = document.createElement('button');
  dismissBtn.className = 'sf-suggestion-dismiss';
  dismissBtn.setAttribute('aria-label', 'Dismiss suggestion');
  dismissBtn.title = 'Dismiss';
  dismissBtn.textContent = '✕';

  chip.appendChild(iconDiv);
  chip.appendChild(contentDiv);
  chip.appendChild(dismissBtn);

  // Position near the field
  shadow.appendChild(chip);
  positionNearElement(chip, targetField);

  // ─── Event Handlers ──────────────────────────────────────────

  const openMore = () =>
    showMultiValueDropdown(targetField, savedValues, fieldLabel, chip, onAccept, onDismiss);

  // Stop the chip from taking focus on mousedown. If the input loses focus,
  // its blur handler removes the chip before a slow click can land.
  chip.addEventListener('mousedown', (e) => e.preventDefault());

  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;

    if (target.closest('.sf-suggestion-dismiss')) {
      dismissWithAnimation(chip, targetField, onDismiss);
      return;
    }

    if (target.closest('.sf-suggestion-multi')) {
      openMore();
      return;
    }

    // Anywhere else on the chip accepts the primary value
    onAccept(primaryValue);
    dismissWithAnimation(chip, targetField, onDismiss);
  });

  chip.addEventListener('keydown', (e) => {
    // Let the "+N more" button handle its own Enter/Space/Tab
    const onMoreBtn = (e.target as HTMLElement).classList.contains('sf-suggestion-multi');
    if (onMoreBtn && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return;

    if (e.key === 'ArrowDown' && hasMore) {
      e.preventDefault();
      openMore();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      dismissWithAnimation(chip, targetField, onDismiss);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      onAccept(primaryValue);
      dismissWithAnimation(chip, targetField, onDismiss);
    }
  });

  activeSuggestions.set(targetField, chip);
  logger.debug(`Showing suggestion for field: ${fieldLabel}`);
}

/**
 * Show a dropdown with multiple saved values.
 */
function showMultiValueDropdown(
  targetField: HTMLElement,
  savedValues: SavedValue[],
  fieldLabel: string,
  parentChip: HTMLElement,
  onAccept: (value: SavedValue) => void,
  onDismiss: () => void
): void {
  closeDropdown();

  const dropdown = document.createElement('div');
  dropdown.className = 'sf-overlay sf-multi-dropdown';
  dropdown.setAttribute('role', 'listbox');
  dropdown.setAttribute('aria-label', `Saved values for ${fieldLabel}`);

  const items: HTMLElement[] = [];

  savedValues.forEach((sv, index) => {
    const item = document.createElement('div');
    item.className = 'sf-multi-item';
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', 'false');
    item.tabIndex = 0;

    if (sv.label) {
      const labelDiv = document.createElement('div');
      labelDiv.className = 'sf-multi-item-label';
      labelDiv.textContent = sv.label;
      item.appendChild(labelDiv);
    }

    const valueDiv = document.createElement('div');
    valueDiv.className = 'sf-multi-item-value';
    valueDiv.textContent = sv.value;
    item.appendChild(valueDiv);

    const pick = () => {
      closeDropdown();
      onAccept(sv);
      targetField.focus();
      dismissWithAnimation(parentChip, targetField, onDismiss);
    };

    item.addEventListener('click', (e) => {
      e.stopPropagation();
      pick();
    });

    // So screen readers know which option is current
    item.addEventListener('focus', () => {
      items.forEach((other) => other.setAttribute('aria-selected', String(other === item)));
    });

    item.addEventListener('keydown', (e) => {
      const next = items[(index + 1) % items.length];
      const prev = items[(index - 1 + items.length) % items.length];

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        next.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        prev.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        pick();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeDropdown();
        targetField.focus();
      }
    });

    items.push(item);
    dropdown.appendChild(item);
  });

  // Close if focus leaves the dropdown (e.g. Tab out)
  dropdown.addEventListener('focusout', (e) => {
    const goingTo = e.relatedTarget as Node | null;
    if (goingTo && !dropdown.contains(goingTo)) closeDropdown();
  });

  getShadowContainer().appendChild(dropdown);
  positionNearElement(dropdown, parentChip, { top: 4 });

  openDropdown = { field: targetField, element: dropdown };
  document.addEventListener('click', closeOnOutsideClick);
  items[0].focus();
}

function closeOnOutsideClick(e: MouseEvent): void {
  if (openDropdown && !e.composedPath().includes(openDropdown.element)) closeDropdown();
}

/**
 * Remove the open dropdown (if any) and its outside-click listener.
 */
function closeDropdown(): void {
  if (!openDropdown) return;
  openDropdown.element.remove();
  openDropdown = null;
  document.removeEventListener('click', closeOnOutsideClick);
}

/**
 * True while the dropdown for this field is open. The field's blur handler
 * checks this so moving focus into the dropdown doesn't hide the chip.
 */
export function hasOpenSuggestionDropdown(field: HTMLElement): boolean {
  return openDropdown?.field === field;
}

/**
 * Open the dropdown from the keyboard, same as clicking "+N more".
 * Returns false if there's no chip or nothing more to show.
 */
export function openSuggestionDropdown(field: HTMLElement): boolean {
  const moreBtn = activeSuggestions.get(field)?.querySelector<HTMLElement>('.sf-suggestion-multi');
  if (!moreBtn) return false;
  moreBtn.click();
  return true;
}

/**
 * Hide the suggestion for a field.
 */
export function hideSuggestion(field: HTMLElement): void {
  if (openDropdown?.field === field) closeDropdown();
  const existing = activeSuggestions.get(field);
  if (existing) {
    removeFromShadow(existing);
    activeSuggestions.delete(field);
  }
}

/**
 * Hide all active suggestions.
 */
export function hideAllSuggestions(): void {
  closeDropdown();
  for (const chip of activeSuggestions.values()) {
    removeFromShadow(chip);
  }
  activeSuggestions.clear();
}

/**
 * Animate out and remove.
 */
function dismissWithAnimation(
  element: HTMLElement,
  field: HTMLElement,
  onDismiss: () => void
): void {
  // Clicks on the chip don't reach the document listener, so close the dropdown here
  if (openDropdown?.field === field) closeDropdown();
  element.classList.add('sf-exiting');
  setTimeout(() => {
    // A newer chip may have replaced this one during the animation
    if (activeSuggestions.get(field) !== element) return;
    hideSuggestion(field);
    onDismiss();
  }, 150);
}
