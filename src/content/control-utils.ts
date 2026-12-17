/**
 * SmartForm Saver — Complex Form Control Utilities
 *
 * Shared helpers for detecting, reading, matching, and setting values on
 * native radio groups, smart <select> elements, ARIA radiogroups, and
 * ARIA combobox/listbox controls (including Google Forms widgets).
 *
 * Strictly Trusted Types safe (no innerHTML / outerHTML / document.write).
 */

export const CONTROL_SELECTORS = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([type="file"])',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="radiogroup"]',
].join(',');

const PLACEHOLDER_OPTION_RE =
  /^((please\s+)?(choose|select)(\s+(an?\s+)?option)?(\.{3}|…)?|-+|—+)$/i;

/** Normalize text for option comparisons. */
export function normalizeOptionText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Check if an element is an HTML radio input. */
export function isRadioInput(element: Element): element is HTMLInputElement {
  return element instanceof HTMLInputElement && element.type.toLowerCase() === 'radio';
}

/** Check if an element is an ARIA radiogroup. */
export function isAriaRadioGroup(element: Element): boolean {
  return element.getAttribute('role') === 'radiogroup';
}

/** Check if an element is an ARIA combobox or listbox. */
export function isAriaDropdown(element: Element): boolean {
  const role = element.getAttribute('role');
  return role === 'combobox' || role === 'listbox';
}

/** Check if an element is any radio-group control (native radio or ARIA radiogroup). */
export function isRadioGroupControl(element: Element): boolean {
  return isRadioInput(element) || isAriaRadioGroup(element);
}

function escapeCssAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Get all native radio inputs belonging to the same logical group as `radio`.
 */
export function getRadioGroupMembers(radio: HTMLInputElement): HTMLInputElement[] {
  if (!isRadioInput(radio)) return [];
  const name = radio.getAttribute('name');
  if (!name) return [radio];

  const scope: ParentNode = radio.form ?? radio.closest('[role="form"], fieldset') ?? document;
  const escapedName = escapeCssAttrValue(name);
  const candidates = scope.querySelectorAll<HTMLInputElement>(
    `input[type="radio"][name="${escapedName}"]`,
  );

  const members: HTMLInputElement[] = [];
  for (const candidate of candidates) {
    if (radio.form && candidate.form !== radio.form) continue;
    members.push(candidate);
  }
  return members.length > 0 ? members : [radio];
}

/**
 * Collect IDs of `[role="listbox"]` popup elements owned by `[role="combobox"]`
 * controls via `aria-controls` or `aria-owns` so they are not double-detected.
 */
export function getControlledListboxIds(elements: Iterable<Element>): Set<string> {
  const controlled = new Set<string>();
  for (const el of elements) {
    if (el.getAttribute('role') !== 'combobox') continue;
    const ids = [el.getAttribute('aria-controls'), el.getAttribute('aria-owns')]
      .filter((v): v is string => Boolean(v))
      .flatMap((v) => v.split(/\s+/));
    for (const id of ids) controlled.add(id);
  }
  return controlled;
}

/**
 * True if `radio` is the first member of its radio group (used to avoid
 * attaching duplicate chips/prompts to every radio option in the same group).
 */
export function isRadioGroupRepresentative(radio: HTMLInputElement): boolean {
  if (radio.closest('[role="radiogroup"]')) return false;
  const members = getRadioGroupMembers(radio);
  return members[0] === radio;
}

/** Clean label text for radio/option comparison. */
export function cleanControlText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\*/g, '')
    .replace(/:\s*$/, '')
    .trim();
}

/**
 * Resolve the human-readable option label for an individual native radio input.
 */
export function getRadioOptionLabel(radio: HTMLInputElement): string {
  const id = radio.getAttribute('id');
  if (id) {
    const escapedId = escapeCssAttrValue(id);
    const explicit = document.querySelector<HTMLLabelElement>(`label[for="${escapedId}"]`);
    if (explicit?.textContent) {
      return cleanControlText(explicit.textContent);
    }
  }

  const parentLabel = radio.closest('label');
  if (parentLabel) {
    const clone = parentLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, textarea, select').forEach((node) => node.remove());
    const text = cleanControlText(clone.textContent ?? '');
    if (text) return text;
  }

  const ariaLabel = radio.getAttribute('aria-label');
  if (ariaLabel) return cleanControlText(ariaLabel);

  const labelledBy = radio.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((lid) => document.getElementById(lid)?.textContent ?? '')
      .filter(Boolean)
      .join(' ');
    if (text.trim()) return cleanControlText(text);
  }

  return radio.value?.trim() ?? '';
}

/**
 * Resolve display text for an ARIA option/radio node.
 */
export function getAriaOptionText(option: Element): string {
  const dataValue = option.getAttribute('data-value')?.trim();
  const ariaLabel = option.getAttribute('aria-label')?.trim();
  const textContent = option.textContent?.trim();
  return textContent || ariaLabel || dataValue || '';
}

/**
 * Score how well a candidate option (`value` and/or `label`) matches `target`.
 * Returns 0 for no match, or a positive rank (higher is better).
 * Avoids unsafe substring matching (e.g., "Male" will not match "Female").
 */
export function scoreOptionMatch(
  candidateValue: string,
  candidateLabel: string,
  target: string,
): number {
  const rawTarget = target.trim();
  const normTarget = normalizeOptionText(rawTarget);
  if (!normTarget) return 0;

  const trimmedVal = candidateValue.trim();
  const normVal = normalizeOptionText(trimmedVal);
  const trimmedLabel = candidateLabel.trim();
  const normLabel = normalizeOptionText(trimmedLabel);

  if (trimmedVal && trimmedVal === rawTarget) return 100;
  if (normVal && normVal === normTarget) return 90;
  if (trimmedLabel && trimmedLabel === rawTarget) return 85;
  if (normLabel && normLabel === normTarget) return 80;

  if (normTarget.length >= 2) {
    const boundaryRe = new RegExp(`(^|\\b)${escapeRegExp(normTarget)}(\\b|$)`, 'i');
    if (normLabel && (normLabel.startsWith(`${normTarget} `) || boundaryRe.test(normLabel))) {
      return 60;
    }
    if (normVal && boundaryRe.test(normVal)) {
      return 50;
    }
  }

  return 0;
}

function isPlaceholderOption(option: HTMLOptionElement): boolean {
  if (option.disabled) return true;
  if (option.value === '' && PLACEHOLDER_OPTION_RE.test(option.textContent?.trim() ?? '')) {
    return true;
  }
  return false;
}

/**
 * Find the best matching `<option>` inside a `<select>` element by value or label.
 */
export function findMatchingSelectOption(
  select: HTMLSelectElement,
  targetValue: string,
): HTMLOptionElement | null {
  let bestOption: HTMLOptionElement | null = null;
  let bestScore = 0;

  for (const option of Array.from(select.options)) {
    if (isPlaceholderOption(option)) continue;
    const score = scoreOptionMatch(option.value, option.textContent ?? '', targetValue);
    if (score > bestScore) {
      bestScore = score;
      bestOption = option;
    }
  }

  return bestOption;
}

function findMatchingElement<T extends Element>(
  candidates: T[],
  getValueAndLabel: (el: T) => { value: string; label: string; disabled?: boolean },
  targetValue: string,
): T | null {
  let best: T | null = null;
  let bestScore = 0;

  for (const candidate of candidates) {
    const { value, label, disabled } = getValueAndLabel(candidate);
    if (disabled) continue;
    const score = scoreOptionMatch(value, label, targetValue);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

function findSelectedAriaOption(dropdown: HTMLElement): HTMLElement | null {
  const direct = dropdown.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
  if (direct) return direct;

  const controlledIds = [
    dropdown.getAttribute('aria-controls'),
    dropdown.getAttribute('aria-owns'),
  ]
    .filter((v): v is string => Boolean(v))
    .flatMap((v) => v.split(/\s+/));

  for (const cid of controlledIds) {
    const target = document.getElementById(cid);
    const match = target?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    if (match) return match;
  }

  return null;
}

function collectAriaDropdownOptions(dropdown: HTMLElement): HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const options: HTMLElement[] = [];

  const collectFrom = (root: Element | null) => {
    if (!root) return;
    for (const opt of root.querySelectorAll<HTMLElement>('[role="option"]')) {
      if (!seen.has(opt)) {
        seen.add(opt);
        options.push(opt);
      }
    }
  };

  collectFrom(dropdown);

  const controlledIds = [
    dropdown.getAttribute('aria-controls'),
    dropdown.getAttribute('aria-owns'),
  ]
    .filter((v): v is string => Boolean(v))
    .flatMap((v) => v.split(/\s+/));

  for (const cid of controlledIds) {
    collectFrom(document.getElementById(cid));
  }

  // Fallback for portal-rendered dropdowns (e.g., Google Forms listbox popups)
  if (options.length === 0) {
    for (const lb of document.querySelectorAll<HTMLElement>('[role="listbox"]')) {
      if (lb.closest('#smartform-saver-shadow-host')) continue;
      if (lb !== dropdown && lb.getAttribute('aria-hidden') === 'true') continue;
      collectFrom(lb);
    }
  }

  return options;
}

function getAriaDropdownOptions(dropdown: HTMLElement): HTMLElement[] {
  return collectAriaDropdownOptions(dropdown).filter((opt) => {
    if (opt.getAttribute('aria-disabled') === 'true') return false;
    const dataVal = opt.getAttribute('data-value');
    const text = getAriaOptionText(opt);
    if (dataVal === '' && (!text || PLACEHOLDER_OPTION_RE.test(text))) return false;
    return !PLACEHOLDER_OPTION_RE.test(text);
  });
}

function triggerActivation(target: HTMLElement): void {
  target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  target.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  target.click();
}

function setNativeInputValue(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    element instanceof HTMLInputElement
      ? window.HTMLInputElement.prototype
      : window.HTMLTextAreaElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) {
    setter.call(element, value);
  } else {
    element.value = value;
  }
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Read the current value (or selected option text) from any supported control.
 * Returns `''` when empty or showing an unselected placeholder option.
 */
export function getControlValue(element: HTMLElement): string {
  if (isRadioInput(element)) {
    const members = getRadioGroupMembers(element);
    const checked = members.find((m) => m.checked);
    if (!checked) return '';
    return getRadioOptionLabel(checked) || checked.value;
  }

  if (isAriaRadioGroup(element)) {
    const checked = element.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
    if (!checked) return '';
    return getAriaOptionText(checked);
  }

  if (element instanceof HTMLSelectElement) {
    if (!element.value) return '';
    const selected = element.selectedOptions?.[0] ?? element.options[element.selectedIndex];
    if (!selected || isPlaceholderOption(selected)) return '';
    return selected.textContent?.trim() || element.value;
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value;
  }

  if (isAriaDropdown(element)) {
    const selectedOption = findSelectedAriaOption(element);
    if (selectedOption) {
      const dataVal = selectedOption.getAttribute('data-value');
      const text = getAriaOptionText(selectedOption);
      if (dataVal === '' || PLACEHOLDER_OPTION_RE.test(text)) return '';
      return text;
    }

    const displayText = element.textContent?.trim() ?? '';
    if (!displayText || PLACEHOLDER_OPTION_RE.test(displayText)) return '';
    return displayText;
  }

  if (element.getAttribute('contenteditable') === 'true' || element.getAttribute('role') === 'textbox') {
    return element.textContent ?? '';
  }

  return '';
}

/**
 * Check whether the control currently holds a value matching `expectedValue`.
 */
export function matchesControlValue(element: HTMLElement, expectedValue: string): boolean {
  if (element instanceof HTMLSelectElement) {
    const selected = element.selectedOptions?.[0] ?? element.options[element.selectedIndex];
    if (!selected || isPlaceholderOption(selected)) return false;
    return scoreOptionMatch(selected.value, selected.textContent ?? '', expectedValue) > 0;
  }

  if (isRadioInput(element)) {
    const members = getRadioGroupMembers(element);
    const checked = members.find((m) => m.checked);
    if (!checked) return false;
    return scoreOptionMatch(checked.value, getRadioOptionLabel(checked), expectedValue) > 0;
  }

  if (isAriaRadioGroup(element)) {
    const checked = element.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
    if (!checked) return false;
    return (
      scoreOptionMatch(
        checked.getAttribute('data-value') ?? '',
        getAriaOptionText(checked),
        expectedValue,
      ) > 0
    );
  }

  if (isAriaDropdown(element)) {
    const current = getControlValue(element);
    if (!current) return false;
    return scoreOptionMatch(current, current, expectedValue) > 0;
  }

  return getControlValue(element) === expectedValue;
}

function selectAriaOption(
  dropdown: HTMLElement,
  options: HTMLElement[],
  value: string,
): boolean {
  const matched = findMatchingElement(
    options,
    (opt) => ({
      value: opt.getAttribute('data-value') ?? opt.getAttribute('value') ?? '',
      label: getAriaOptionText(opt),
      disabled: opt.getAttribute('aria-disabled') === 'true',
    }),
    value,
  );
  if (!matched) return false;

  triggerActivation(matched);

  // Sync ARIA attributes in case host page/test DOM lacks framework listeners
  if (matched.getAttribute('aria-selected') !== 'true') {
    for (const opt of collectAriaDropdownOptions(dropdown)) {
      opt.setAttribute('aria-selected', String(opt === matched));
    }
  }
  if (dropdown.getAttribute('aria-expanded') === 'true') {
    dropdown.setAttribute('aria-expanded', 'false');
  }
  dropdown.dispatchEvent(new Event('input', { bubbles: true }));
  dropdown.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/**
 * Set a control's value in a framework-compatible, Trusted Types-safe way.
 * Returns `true` if a matching value/option was applied.
 */
export function setControlValue(element: HTMLElement, value: string): boolean {
  if (isRadioInput(element)) {
    const members = getRadioGroupMembers(element);
    const matched = findMatchingElement(
      members,
      (radio) => ({
        value: radio.value,
        label: getRadioOptionLabel(radio),
        disabled: radio.disabled,
      }),
      value,
    );
    if (!matched) return false;

    if (!matched.checked) {
      matched.click();
    }
    if (!matched.checked) {
      matched.checked = true;
    }
    matched.dispatchEvent(new Event('input', { bubbles: true }));
    matched.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (isAriaRadioGroup(element)) {
    const radios = Array.from(element.querySelectorAll<HTMLElement>('[role="radio"]'));
    const matched = findMatchingElement(
      radios,
      (radio) => ({
        value: radio.getAttribute('data-value') ?? '',
        label: getAriaOptionText(radio),
        disabled: radio.getAttribute('aria-disabled') === 'true',
      }),
      value,
    );
    if (!matched) return false;

    triggerActivation(matched);
    if (matched.getAttribute('aria-checked') !== 'true') {
      for (const radio of radios) {
        radio.setAttribute('aria-checked', String(radio === matched));
      }
    }
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (element instanceof HTMLSelectElement) {
    const matched = findMatchingSelectOption(element, value);
    if (!matched) return false;

    element.value = matched.value;
    matched.selected = true;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (isAriaDropdown(element)) {
    let options = getAriaDropdownOptions(element);
    if (options.length === 0) {
      // Open closed dropdown to populate options (e.g., Google Forms / MUI portals)
      triggerActivation(element);
      options = getAriaDropdownOptions(element);
    }

    if (options.length > 0) {
      return selectAriaOption(element, options, value);
    }

    if (element instanceof HTMLInputElement) {
      setNativeInputValue(element, value);
      return true;
    }

    return false;
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    setNativeInputValue(element, value);
    return true;
  }

  if (element.getAttribute('contenteditable') === 'true' || element.getAttribute('role') === 'textbox') {
    element.textContent = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  return false;
}

/**
 * Async wrapper around `setControlValue` that retries once after a short tick
 * if a lazy ARIA combobox/listbox renders its portal options asynchronously.
 */
export async function applyControlValue(element: HTMLElement, value: string): Promise<boolean> {
  if (setControlValue(element, value)) return true;
  if (!isAriaDropdown(element)) return false;

  await new Promise((resolve) => setTimeout(resolve, 60));
  if (!element.isConnected) return false;
  const options = getAriaDropdownOptions(element);
  if (options.length === 0) return false;
  return selectAriaOption(element, options, value);
}
