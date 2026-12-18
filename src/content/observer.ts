/**
 * SmartForm Saver — DOM Observer
 *
 * Watches for dynamically added or revealed form fields across light DOM
 * and open Shadow DOM roots using incremental MutationObserver scans and
 * SPA navigation hooks.
 */

import { logger } from '../shared/utils/logger';
import {
  FIELD_SELECTORS,
  collectOpenShadowRoots,
  detectFields,
  invalidateSiblingLabelCache,
  isInsideOwnShadowHost,
} from './field-detector';

type FieldCallback = (fields: HTMLElement[]) => void;

/** Track already-emitted visible elements to avoid duplicate handling. */
let processedElements = new WeakSet<Element>();

/** Active MutationObservers keyed by root node (document.body or open ShadowRoot). */
const rootObservers = new Map<Node, MutationObserver>();

/** Mutated subtrees queued for the next debounced incremental scan. */
const pendingRoots = new Set<ParentNode>();

/** Debounce timer for mutation callbacks. */
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

/** The current callback for new field detection. */
let onNewFields: FieldCallback | null = null;

/** Cleanup callback for SPA navigation hooks. */
let cleanupNavigationHooks: (() => void) | null = null;

const DEBOUNCE_MS = 250;
const OBSERVED_ATTRIBUTES = ['hidden', 'style', 'class', 'aria-hidden', 'disabled'];

/**
 * Start observing the DOM (including open Shadow DOM roots) and SPA navigation
 * for new or newly revealed form fields.
 */
export function startObserving(callback: FieldCallback): void {
  if (rootObservers.size > 0 || cleanupNavigationHooks) {
    stopObserving();
  }

  onNewFields = callback;

  if (document.body) {
    for (const field of detectFields(document.body)) {
      processedElements.add(field);
    }
    observeRoot(document.body);
  }
  attachNavigationHooks();

  logger.info('DOM observer started');
}

/**
 * Stop observing the DOM and clean up all shadow observers and navigation hooks.
 */
export function stopObserving(): void {
  for (const obs of rootObservers.values()) {
    obs.disconnect();
  }
  rootObservers.clear();
  pendingRoots.clear();

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  if (cleanupNavigationHooks) {
    cleanupNavigationHooks();
    cleanupNavigationHooks = null;
  }

  processedElements = new WeakSet<Element>();
  invalidateSiblingLabelCache();
  onNewFields = null;
  logger.info('DOM observer stopped');
}

function observeRoot(root: ParentNode): void {
  if (rootObservers.has(root)) return;
  if (root instanceof ShadowRoot && root.host.id === 'smartform-saver-shadow-host') return;
  if (root instanceof Node && isInsideOwnShadowHost(root)) return;

  const obs = new MutationObserver((mutations) => {
    let dirty = false;

    for (const mutation of mutations) {
      if (mutation.type === 'childList') {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement) || isInsideOwnShadowHost(node)) continue;
          pendingRoots.add(node);
          dirty = true;
          attachShadowObservers(node);
        }

        for (const node of mutation.removedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          clearRemovedSubtree(node);
          dirty = true;
        }
      } else if (mutation.type === 'attributes') {
        if (mutation.target instanceof HTMLElement && !isInsideOwnShadowHost(mutation.target)) {
          pendingRoots.add(mutation.target);
          dirty = true;
        }
      }
    }

    if (!dirty) return;

    invalidateSiblingLabelCache();
    scheduleIncrementalScan();
  });

  obs.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: OBSERVED_ATTRIBUTES,
  });

  rootObservers.set(root, obs);
  attachShadowObservers(root);
}

function attachShadowObservers(root: ParentNode): void {
  for (const shadow of collectOpenShadowRoots(root)) {
    observeRoot(shadow);
  }
}

function clearRemovedSubtree(node: HTMLElement): void {
  if (node.matches(FIELD_SELECTORS)) {
    processedElements.delete(node);
  }
  for (const child of node.querySelectorAll(FIELD_SELECTORS)) {
    processedElements.delete(child);
  }

  // Disconnect observers whose shadow hosts were removed from the document
  for (const [observedNode, obs] of rootObservers) {
    if (observedNode instanceof ShadowRoot && !observedNode.host.isConnected) {
      obs.disconnect();
      rootObservers.delete(observedNode);
    }
  }
}

function scheduleIncrementalScan(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    processPendingRoots();
  }, DEBOUNCE_MS);
}

function collapsePendingRoots(roots: ParentNode[]): ParentNode[] {
  const unique = Array.from(new Set(roots)).filter((root) =>
    root instanceof Node ? root.isConnected : true,
  );
  return unique.filter((candidate) => {
    if (!(candidate instanceof Node)) return true;
    return !unique.some(
      (other) => other !== candidate && other instanceof Node && other.contains(candidate),
    );
  });
}

function processPendingRoots(): void {
  if (!onNewFields) {
    pendingRoots.clear();
    return;
  }

  const roots = collapsePendingRoots([...pendingRoots]);
  pendingRoots.clear();
  if (roots.length === 0) return;

  const newFields: HTMLElement[] = [];
  for (const root of roots) {
    const detected = detectFields(root);
    for (const field of detected) {
      if (!processedElements.has(field)) {
        processedElements.add(field);
        newFields.push(field);
      }
    }
  }

  if (newFields.length > 0) {
    logger.debug(`Found ${newFields.length} new fields`);
    onNewFields(newFields);
  }
}

function attachNavigationHooks(): void {
  const scheduleFullRescan = () => {
    invalidateSiblingLabelCache();
    if (document.body) {
      pendingRoots.add(document.body);
      attachShadowObservers(document.body);
      scheduleIncrementalScan();
    }
  };

  const origPushState = window.history.pushState;
  const origReplaceState = window.history.replaceState;

  window.history.pushState = function (...args: Parameters<History['pushState']>) {
    origPushState.apply(window.history, args);
    scheduleFullRescan();
  };

  window.history.replaceState = function (...args: Parameters<History['replaceState']>) {
    origReplaceState.apply(window.history, args);
    scheduleFullRescan();
  };

  window.addEventListener('popstate', scheduleFullRescan);
  window.addEventListener('hashchange', scheduleFullRescan);

  cleanupNavigationHooks = () => {
    window.history.pushState = origPushState;
    window.history.replaceState = origReplaceState;
    window.removeEventListener('popstate', scheduleFullRescan);
    window.removeEventListener('hashchange', scheduleFullRescan);
  };
}

/**
 * Mark an element as processed (prevents re-processing).
 */
export function markProcessed(element: Element): void {
  processedElements.add(element);
}

/**
 * Check if an element has been processed.
 */
export function isProcessed(element: Element): boolean {
  return processedElements.has(element);
}

/**
 * Force a rescan of the entire page (including open Shadow DOM roots) for new fields.
 */
export function rescan(): void {
  if (!onNewFields) return;
  invalidateSiblingLabelCache();
  pendingRoots.clear();
  if (document.body) {
    attachShadowObservers(document.body);
    pendingRoots.add(document.body);
    processPendingRoots();
  }
}
