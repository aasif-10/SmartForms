/**
 * SmartForm Saver — Page-level heuristic
 *
 * Decides whether the current page looks like a real data-collection form.
 * The content script is injected on every site (<all_urls>), so this check
 * runs BEFORE the MutationObserver is attached. Pages that fail it are
 * silently ignored (search bars, chat boxes, single login inputs, ...).
 */

/** Minimum number of fillable fields a <form> needs to count as a real form. */
export const MIN_FORM_FIELDS = 3;

interface KnownProvider {
  /** Exact hostname, or a parent domain (matches itself and its subdomains). */
  host: string;
  /** Optional required path prefix (e.g. Google Forms lives under /forms). */
  pathPrefix?: string;
}

/** Form providers where we always run (their DOM is not made of plain <form>s). */
const KNOWN_FORM_PROVIDERS: readonly KnownProvider[] = [
  { host: 'docs.google.com', pathPrefix: '/forms' },
  { host: 'forms.gle' },
  { host: 'typeform.com' },
  { host: 'jotform.com' },
  { host: 'surveymonkey.com' },
  { host: 'forms.office.com' },
];

/** Inputs that never hold user data worth suggesting/saving. */
const NON_DATA_INPUT_TYPES = new Set([
  'hidden', 'submit', 'button', 'reset', 'image', 'file',
  'search', 'checkbox', 'radio',
]);

/** Whitelist check: is this a known form provider? */
export function isKnownFormProvider(hostname: string, pathname: string): boolean {
  const host = hostname.toLowerCase();
  return KNOWN_FORM_PROVIDERS.some(({ host: provider, pathPrefix }) => {
    const hostMatches = host === provider || host.endsWith(`.${provider}`);
    return hostMatches && (!pathPrefix || pathname.startsWith(pathPrefix));
  });
}

/** Count the data-entry fields inside a form (ignores search/buttons/hidden/etc.). */
function countDataFields(form: HTMLFormElement): number {
  let count = 0;
  for (const el of form.querySelectorAll<HTMLElement>('input, textarea, select')) {
    if (el instanceof HTMLInputElement) {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase();
      if (NON_DATA_INPUT_TYPES.has(type)) continue;
    }
    count++;
  }
  return count;
}

/** DOM check: does the page contain a <form> with at least MIN_FORM_FIELDS fields? */
export function hasRealForm(root: ParentNode = document): boolean {
  for (const form of root.querySelectorAll<HTMLFormElement>('form')) {
    // Skip forms that are explicitly search forms
    if (form.getAttribute('role') === 'search') continue;
    if (countDataFields(form) >= MIN_FORM_FIELDS) return true;
  }
  return false;
}

/**
 * Main entry point. True when the extension should activate on this page:
 * a known form provider, or a generic page with a real multi-field <form>.
 */
export function shouldRunOnPage(
  hostname: string = window.location.hostname,
  pathname: string = window.location.pathname,
  root: ParentNode = document,
): boolean {
  if (isKnownFormProvider(hostname, pathname)) return true;
  return hasRealForm(root);
}
