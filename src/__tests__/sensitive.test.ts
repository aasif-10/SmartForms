/**
 * SmartForm Saver — Sensitive Field Tests
 */

import { describe, it, expect } from 'vitest';
import { isSensitiveElement, isSensitiveText } from '../shared/constants/sensitive';
import { classifyField } from '../shared/classifier/field-classifier';
import type { FieldMetadata } from '../shared/types';

function makeMetadata(label: string): FieldMetadata {
  return {
    label,
    placeholder: '',
    name: '',
    id: '',
    ariaLabel: '',
    autocomplete: '',
    title: '',
    type: 'text',
    nearbyText: '',
    combinedText: label,
  };
}

function makeElement(
  tag: keyof HTMLElementTagNameMap,
  attributes: Record<string, string> = {},
): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

describe('Sensitive Field Detection', () => {
  describe('isSensitiveText', () => {
    const sensitiveLabels = [
      'Password',
      'Enter your password',
      'OTP',
      'One-time password',
      'CVV',
      'CVC',
      'Security Code',
      'Credit Card Number',
      'Card Number',
      'Account Number',
      'SSN',
      'Social Security Number',
      'Secret Key',
      'API Key',
      'Access Token',
      'Captcha',
    ];

    for (const label of sensitiveLabels) {
      it(`should detect "${label}" as sensitive`, () => {
        expect(isSensitiveText(label)).toBe(true);
      });
    }

    const nonSensitiveLabels = [
      'First Name',
      'Email',
      'Phone Number',
      'Register Number',
      'College',
      'Address',
      'Date of Birth',
    ];

    for (const label of nonSensitiveLabels) {
      it(`should NOT detect "${label}" as sensitive`, () => {
        expect(isSensitiveText(label)).toBe(false);
      });
    }
  });

  describe('Classifier skips sensitive fields', () => {
    it('should return no classifications for password fields', () => {
      const meta = makeMetadata('Password');
      const results = classifyField(meta);
      expect(results.length).toBe(0);
    });

    it('should return no classifications for OTP fields', () => {
      const meta = makeMetadata('OTP');
      const results = classifyField(meta);
      expect(results.length).toBe(0);
    });

    it('should return no classifications for CVV fields', () => {
      const meta = makeMetadata('CVV');
      const results = classifyField(meta);
      expect(results.length).toBe(0);
    });

    it('should return no classifications for credit card fields', () => {
      const meta = makeMetadata('Credit Card Number');
      const results = classifyField(meta);
      expect(results.length).toBe(0);
    });
  });

  describe('isSensitiveElement', () => {
    describe('input types', () => {
      for (const type of ['password', 'hidden']) {
        it(`should detect input type="${type}" as sensitive`, () => {
          expect(isSensitiveElement(makeElement('input', { type }))).toBe(true);
        });
      }

      // The DOM already lowercases a known input type, so this checks the
      // markup form, not the toLowerCase() call in isSensitiveElement().
      it('should detect type="PASSWORD" written in upper case in the markup', () => {
        expect(isSensitiveElement(makeElement('input', { type: 'PASSWORD' }))).toBe(true);
      });

      for (const type of ['text', 'email', 'tel', 'number', 'date', 'checkbox']) {
        it(`should NOT detect a plain input type="${type}" as sensitive`, () => {
          expect(isSensitiveElement(makeElement('input', { type }))).toBe(false);
        });
      }

      it('should NOT detect an input with no attributes as sensitive', () => {
        expect(isSensitiveElement(makeElement('input'))).toBe(false);
      });
    });

    describe('autocomplete attribute', () => {
      const sensitiveValues = [
        'current-password',
        'new-password',
        'one-time-code',
        'cc-number',
        'cc-csc',
        'cc-exp',
        'cc-exp-month',
        'cc-name',
        'billing cc-number',
      ];

      for (const autocomplete of sensitiveValues) {
        it(`should detect autocomplete="${autocomplete}" as sensitive`, () => {
          const element = makeElement('input', { type: 'text', autocomplete });
          expect(isSensitiveElement(element)).toBe(true);
        });
      }

      it('should match autocomplete values case-insensitively', () => {
        const otp = makeElement('input', { type: 'text', autocomplete: 'ONE-TIME-CODE' });
        const card = makeElement('input', { type: 'text', autocomplete: 'CC-Number' });
        expect(isSensitiveElement(otp)).toBe(true);
        expect(isSensitiveElement(card)).toBe(true);
      });

      it('should NOT treat autocomplete="off" alone as sensitive', () => {
        const element = makeElement('input', { type: 'text', autocomplete: 'off' });
        expect(isSensitiveElement(element)).toBe(false);
      });

      it('should still detect autocomplete="off" fields with a sensitive name', () => {
        const element = makeElement('input', { type: 'text', autocomplete: 'off', name: 'otp' });
        expect(isSensitiveElement(element)).toBe(true);
      });

      for (const autocomplete of ['on', 'email', 'given-name', 'tel', 'postal-code', 'username']) {
        it(`should NOT detect autocomplete="${autocomplete}" as sensitive`, () => {
          const element = makeElement('input', { type: 'text', autocomplete });
          expect(isSensitiveElement(element)).toBe(false);
        });
      }
    });

    describe('text attributes', () => {
      const sensitiveAttributes: Array<[string, string]> = [
        ['name', 'password'],
        ['name', 'otp_code'],
        ['name', 'cc_num'],
        ['id', 'cvv'],
        ['id', 'ssn'],
        ['placeholder', 'Enter your card number'],
        ['placeholder', 'One-time password'],
        ['aria-label', 'Security code'],
        ['aria-label', 'Aadhaar'],
        ['title', 'API key'],
        ['title', 'Captcha'],
      ];

      for (const [attribute, value] of sensitiveAttributes) {
        it(`should detect ${attribute}="${value}" as sensitive`, () => {
          const element = makeElement('input', { type: 'text', [attribute]: value });
          expect(isSensitiveElement(element)).toBe(true);
        });
      }

      const safeAttributes: Array<[string, string]> = [
        ['name', 'first_name'],
        ['id', 'email'],
        ['placeholder', 'Phone number'],
        ['aria-label', 'Date of birth'],
        ['title', 'College'],
      ];

      for (const [attribute, value] of safeAttributes) {
        it(`should NOT detect ${attribute}="${value}" as sensitive`, () => {
          const element = makeElement('input', { type: 'text', [attribute]: value });
          expect(isSensitiveElement(element)).toBe(false);
        });
      }

      it('should flag the field when only one of several attributes is sensitive', () => {
        const element = makeElement('input', {
          type: 'text',
          name: 'field_7',
          id: 'q7',
          placeholder: 'Type here',
          'aria-label': 'Verification code',
        });
        expect(isSensitiveElement(element)).toBe(true);
      });

      it('should ignore attributes it does not inspect', () => {
        const element = makeElement('input', { type: 'text', 'data-label': 'Password' });
        expect(isSensitiveElement(element)).toBe(false);
      });
    });

    describe('non-input elements', () => {
      it('should detect a textarea with a sensitive aria-label', () => {
        const element = makeElement('textarea', { 'aria-label': 'Security answer' });
        expect(isSensitiveElement(element)).toBe(true);
      });

      it('should detect a select with a credit card autocomplete value', () => {
        const element = makeElement('select', { autocomplete: 'cc-exp-year' });
        expect(isSensitiveElement(element)).toBe(true);
      });

      it('should NOT detect a textarea with ordinary attributes', () => {
        const element = makeElement('textarea', { name: 'address', placeholder: 'Your address' });
        expect(isSensitiveElement(element)).toBe(false);
      });

      it('should only apply the input type check to <input> elements', () => {
        // <object> reflects its type attribute as .type, so this fails if the
        // HTMLInputElement guard is dropped.
        const element = makeElement('object', { type: 'password' });
        expect((element as HTMLObjectElement).type).toBe('password');
        expect(isSensitiveElement(element)).toBe(false);
      });
    });
  });
});
