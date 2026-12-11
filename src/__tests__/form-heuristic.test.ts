import { describe, it, expect, beforeEach } from 'vitest';
import { isFormPage, detectFields } from '../content/field-detector';

describe('Form page heuristic & search input exclusion', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    Object.defineProperty(window, 'location', {
      value: { hostname: 'example.com', pathname: '/' },
      writable: true,
    });
  });

  it('activates on Google Forms URLs even without standard <form> inputs', () => {
    Object.defineProperty(window, 'location', {
      value: { hostname: 'docs.google.com', pathname: '/forms/d/e/1FAIpQL/viewform' },
      writable: true,
    });
    expect(isFormPage()).toBe(true);
  });

  it('does not activate on generic pages with only a search bar', () => {
    document.body.innerHTML = `
      <form action="/search">
        <input type="search" name="q" />
        <input type="submit" value="Search" />
      </form>
    `;
    expect(isFormPage()).toBe(false);
  });

  it('does not activate on a form with fewer than 3 inputs', () => {
    document.body.innerHTML = `
      <form>
        <input type="text" name="user" />
        <input type="email" name="email" />
      </form>
    `;
    expect(isFormPage()).toBe(false);
  });

  it('activates on a form with 3 or more non-search inputs', () => {
    document.body.innerHTML = `
      <form>
        <input type="text" name="firstName" />
        <input type="text" name="lastName" />
        <input type="email" name="email" />
      </form>
    `;
    expect(isFormPage()).toBe(true);
  });

  it('excludes input[type="search"] in detectFields', () => {
    document.body.innerHTML = `
      <input type="search" id="search-box" />
      <input type="text" id="name-box" />
    `;
    // jsdom elements have 0x0 dimensions unless mocked
    document.querySelectorAll('input').forEach((el) => {
      Object.defineProperty(el, 'offsetWidth', { value: 100, configurable: true });
      Object.defineProperty(el, 'offsetHeight', { value: 20, configurable: true });
      Object.defineProperty(el, 'offsetParent', { value: document.body, configurable: true });
      el.getBoundingClientRect = () =>
        ({ width: 100, height: 20, top: 0, left: 0, bottom: 20, right: 100, x: 0, y: 0, toJSON: () => {} });
    });

    const fields = detectFields();
    expect(fields.map((f) => f.id)).toEqual(['name-box']);
  });
});
