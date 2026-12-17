import { beforeEach, describe, expect, it } from 'vitest';
import { hasRealForm, isKnownFormProvider, shouldRunOnPage } from '../content/page-heuristic';
import { detectFields } from '../content/field-detector';

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('isKnownFormProvider', () => {
  it('matches Google Forms only under /forms', () => {
    expect(isKnownFormProvider('docs.google.com', '/forms/d/e/abc/viewform')).toBe(true);
    expect(isKnownFormProvider('docs.google.com', '/document/d/abc')).toBe(false);
  });
  it('matches provider subdomains but not lookalikes', () => {
    expect(isKnownFormProvider('acme.typeform.com', '/to/xyz')).toBe(true);
    expect(isKnownFormProvider('nottypeform.com', '/')).toBe(false);
  });
});

describe('hasRealForm', () => {
  it('ignores a lone search bar', () => {
    document.body.innerHTML = '<form role="search"><input type="search"></form>';
    expect(hasRealForm()).toBe(false);
  });
  it('ignores a standalone input with no <form>', () => {
    document.body.innerHTML = '<input type="text">';
    expect(hasRealForm()).toBe(false);
  });
  it('ignores a 2-field login form', () => {
    document.body.innerHTML = '<form><input type="email"><input type="password"><button>Go</button></form>';
    expect(hasRealForm()).toBe(false);
  });
  it('accepts a form with 3+ data fields', () => {
    document.body.innerHTML =
      '<form><input type="text"><input type="email"><textarea></textarea><input type="submit"></form>';
    expect(hasRealForm()).toBe(true);
  });
  it('does not count hidden/search/submit inputs toward the threshold', () => {
    document.body.innerHTML =
      '<form><input type="text"><input type="hidden"><input type="search"><input type="submit"></form>';
    expect(hasRealForm()).toBe(false);
  });
});

describe('shouldRunOnPage', () => {
  it('runs on Google Forms even without a <form> element', () => {
    expect(shouldRunOnPage('docs.google.com', '/forms/d/e/abc/viewform')).toBe(true);
  });
  it('does not run on a generic page with only a search bar', () => {
    document.body.innerHTML = '<input type="search">';
    expect(shouldRunOnPage('github.com', '/')).toBe(false);
  });
});

describe('detectFields', () => {
  it('skips search inputs', () => {
    document.body.innerHTML =
      '<input type="search"><div role="search"><input type="text"></div><input type="text" id="ok">';
    for (const el of document.querySelectorAll('input')) {
      Object.defineProperty(el, 'offsetParent', { get: () => document.body });
    }
    const found = detectFields();
    expect(found.map(f => f.id)).toEqual(['ok']);
  });
});
