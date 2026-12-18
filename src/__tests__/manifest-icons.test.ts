/**
 * SmartForm Saver — Manifest Icon Tests
 *
 * Chrome expects an icon file for every size declared in the manifest,
 * and each PNG should actually be that size (the shipped icons were
 * all 1024x1024 regardless of their file names).
 */

import { describe, it, expect } from 'vitest';
/* eslint-disable @typescript-eslint/ban-ts-comment */
// Ambient declaration for Node process (same pattern as onboarding.test.ts)
declare const process: { cwd(): string };
// @ts-ignore
import fs from 'fs';
// @ts-ignore
import path from 'path';

const { readFileSync } = fs;
const { resolve } = path;
const publicDir = resolve(process.cwd(), 'public');
const manifest = JSON.parse(
  readFileSync(resolve(publicDir, 'manifest.json'), 'utf-8'),
);

/** Width/height from a PNG's IHDR chunk (bytes 16-24). */
function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(resolve(publicDir, file));
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe('Manifest icons', () => {
  it.each([16, 32, 48, 128])('declares a %ipx icon', (size) => {
    expect(manifest.icons[String(size)]).toBe(`icons/icon-${size}.png`);
    expect(manifest.action.default_icon[String(size)]).toBe(
      `icons/icon-${size}.png`,
    );
  });

  it.each([16, 32, 48, 128])('icon-%i.png is really %ipx', (size) => {
    expect(pngSize(`icons/icon-${size}.png`)).toEqual({
      width: size,
      height: size,
    });
  });
});
