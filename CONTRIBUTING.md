# Contributing to SmartForms

Thank you for your interest in contributing to **SmartForms**! Whether you are fixing a bug, expanding field classification aliases, improving test coverage, or building a new autofill capability, every contribution helps make form-filling faster and more private.

> [!NOTE]
> **WOCS 2026 Contributors:** If you are participating in **WOCS 2026**, please register at [woc.codesocial.tech](https://woc.codesocial.tech), use the SmartForms project forum on the [Code Social Discord](https://discord.gg/MSTNyRSPYW) (`#find-a-project`) for questions and discussions, and follow all issue labels and contribution guidelines in this document so your contributions can be evaluated fairly.

---

## Table of Contents

1. [Dependencies and Requirements](#1-dependencies-and-requirements)
2. [Project Setup Instructions](#2-project-setup-instructions)
3. [How to Contribute](#3-how-to-contribute)
4. [Difficulty Levels](#4-difficulty-levels)
5. [Issue Assignment](#5-issue-assignment)
6. [Code Style and Conventions](#6-code-style-and-conventions)
7. [Testing](#7-testing)
8. [Pull Request Guidelines](#8-pull-request-guidelines)
9. [Project-Specific Rules](#9-project-specific-rules)
10. [AI Policy](#10-ai-policy)

---

## 1. Dependencies and Requirements

Before setting up the project, ensure you have:

- **Node.js:** `v20.x` or later (CI runs on Node 20 in `.github/workflows/ci.yml`)
- **npm:** Included with Node.js (uses `package-lock.json` via `npm install` / `npm ci`)
- **Git:** For version control and fork/PR workflows
- **Browser:** Google Chrome or a Chromium-based browser supporting **Manifest V3**

### Key Project Dependencies

- **Runtime:** `react` (`^18.3.1`), `react-dom` (`^18.3.1`)
- **Build & Tooling:** `vite` (`^6.0.3`), `@vitejs/plugin-react`, `typescript` (`^5.7.2`), `@types/chrome`
- **Testing & Linting:** `vitest` (`^2.1.8`), `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `eslint` (`^8.57.1`), `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`

---

## 2. Project Setup Instructions

1. **Fork and clone the repository:**
   ```bash
   git clone https://github.com/YOUR_USERNAME/SmartForms.git
   cd SmartForms
   ```
   Add the upstream repository so you can stay up to date:
   ```bash
   git remote add upstream https://github.com/aasif-10/SmartForms.git
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Build the extension:**
   ```bash
   npm run build
   ```
   For development with watch mode and inline source maps:
   ```bash
   npm run dev
   ```

4. **Load the extension in Chrome:**
   - Navigate to `chrome://extensions/`
   - Turn on **Developer mode**
   - Click **Load unpacked** and select the `dist/` folder
   - After rebuilding, click the **Reload** icon on the SmartForm Saver card in `chrome://extensions/`

5. **Run verification scripts:**
   ```bash
   npm run check         # Run typecheck, lint, test, and build in one command
   npm run typecheck     # Run tsc --noEmit
   npm run test          # Run Vitest unit & component tests
   npm run test:coverage # Run Vitest with coverage report
   npm run lint          # Run ESLint across src/
   ```

6. **Manual form testing:**
   - Open `test-forms/index.html` in Chrome to exercise field detection, autofill chips, and save dialogs locally without needing an external site.

---

## 3. How to Contribute

You can contribute to SmartForms in several ways:

- **Work on existing issues:** Browse the [Issues page](https://github.com/aasif-10/SmartForms/issues) and pick an open, unassigned issue matching your skill level.
- **Report bugs:** Open an issue describing the page/form structure, expected behavior, actual behavior, Chrome version, and reproduction steps (avoid including personal or sensitive data).
- **Suggest features:** Open an issue explaining the use case and why it aligns with SmartForms' privacy-first mission.
- **Improve tests & documentation:** Expand unit/component coverage in `src/__tests__/` or clarify guides and inline docs.

---

## 4. Difficulty Levels

Issues in this repository use **WOCS labels** to indicate scope and expected complexity. During **WOCS 2026**, these exact, case-sensitive labels are used to categorize and evaluate contributions:

- **`level 1`** — **Beginner-friendly, simple changes** *(2 WOCS points)*: Ideal for first-time contributors (e.g., documentation improvements, taxonomy/alias additions, focused unit tests, or minor UI polish).
- **`level 2`** — **Moderate complexity, requires some understanding of the codebase** *(5 WOCS points)*: Involves working across a component or module (e.g., popup/options UI features, detector heuristics, keyboard/accessibility enhancements, or storage updates).
- **`level 3`** — **Advanced, requires deeper technical knowledge** *(11 WOCS points)*: Involves core architectural changes, complex DOM/framework autofill edge cases, observer performance, or multi-module workflows.

### WOCS PR Evaluation Rules

- Every eligible WOCS PR must carry the `wocs` label and **exactly one** difficulty label (`level 1`, `level 2`, or `level 3`) **before merging**.
- When you reference an assigned issue in your PR description (e.g., `Closes #12`), the **WOCS Label Check** bot automatically applies `wocs` and inherits the linked issue's difficulty label if none is set yet.
- The **WOCS Label Check** CI job validates that `wocs` and exactly one difficulty label (`level 1`, `level 2`, or `level 3`) are present (all labels are case-sensitive). Maintainers/admins can add `skip-wocs` on non-WOCS maintenance PRs.
- Once a PR is merged, its assigned difficulty level is final. Track progress on the [WOCS Leaderboard](https://woc.codesocial.tech/leaderboard).

---

## 5. Issue Assignment

To avoid duplicate work and keep contributions fair for everyone:

1. **Star the repo & claim an issue with `/assign` before raising a PR:** Please ⭐ **star the repository** first, then leave a `/assign` comment on an open, unassigned issue (our GitHub bot will verify and assign you automatically). Do **not** open a pull request for an issue until you are assigned to it.
2. **Maximum 2 Open Issues at a Time:** Each contributor can be assigned to at most **2 open issues** simultaneously. Finish/merge an existing issue or comment `/unassign` before claiming a new one.
3. **7-Day PR Deadline:** Once assigned, you have **7 days** to raise a Pull Request referencing the issue (e.g., `Closes #6`). If no PR is raised within 7 days, the bot will automatically unassign you so other contributors can claim the issue.
4. **Do not work on already-assigned issues:** If an issue is already assigned to another contributor (or already has an active pull request linked to it), please pick a different open issue instead of submitting competing work.
5. **Releasing an issue & staying communicative:** If you get stuck, ask questions in the issue comments or the Discord project forum. If you can no longer complete an assigned issue, comment `/unassign` to release it immediately.

---

## 6. Code Style and Conventions

- **TypeScript Strict Mode:** `tsconfig.json` enforces `"strict": true`. Keep types accurate and avoid introducing `any` (`@typescript-eslint/no-explicit-any` emits warnings).
- **Unused Variables:** Prefix intentionally unused parameters with `_` (configured via `argsIgnorePattern: '^_'` in `.eslintrc.cjs`).
- **Path Aliases:** Use consistent imports matching `tsconfig.json`, `vite.config.ts`, and `vitest.config.ts` (`@shared/*`, `@content/*`, `@popup/*`, `@options/*`, `@onboarding/*`, `@background/*`), or clean relative imports within a module.
- **CSS Naming:** Prefix extension page classes with `sf-` (e.g., `sf-popup-header`, `sf-btn-primary`) to stay consistent with existing stylesheets.
- **Small, Focused Functions:** Keep functions single-purpose with shallow nesting, JSDoc comments on exported functions/interfaces, and concise comments explaining *why* non-obvious logic exists.
- **Commit Messages:** Use clear, descriptive commit messages with conventional prefixes where appropriate:
  - `feat:` for new features
  - `fix:` for bug fixes
  - `docs:` for documentation changes
  - `test:` for test additions or updates
  - `refactor:` for internal code improvements
  - `ci:` for workflow or build updates

---

## 7. Testing

Before submitting any pull request, you must verify your changes locally:

1. **Run the automated suite locally** (mirrors `.github/workflows/ci.yml`):
   ```bash
   npm run check
   ```
   *(This runs `typecheck`, `lint`, `test`, and `build`. You can also run `npm run test:coverage`.)*
2. **Run and verify the extension in Chrome:**
   - Load the rebuilt `dist/` folder in `chrome://extensions/`.
   - Test your changes against `test-forms/index.html` (and real forms or Google Forms if applicable).
   - Verify that existing functionality (field detection, autofill chips, save dialogs, popup/options views, and sensitive-field blocking) is **not broken**.
3. **Add or update tests:** Include unit or component tests in `src/__tests__/` for new logic or bug fixes.
4. **Document your testing in the PR description:** Clearly list the commands you ran (`npm run check`, `npm run test:coverage`, etc.) and the manual test scenarios you verified in the browser.

---

## 8. Pull Request Guidelines

Follow these steps when opening a pull request against `aasif-10/SmartForms:main`:

1. **Create a separate branch for each issue:**
   ```bash
   git fetch upstream
   git checkout main
   git merge upstream/main
   git checkout -b feat/issue-short-description
   ```
2. **Keep PRs focused on one issue:** Do not bundle unrelated fixes, formatting sweeps, or multiple issues into a single PR.
3. **Reference the issue number in the PR description:** Use GitHub closing keywords such as `Closes #6` or `Fixes #12` so the issue links and closes automatically on merge.
4. **Explain what changed and how it was tested:** Summarize the changes made, why the approach was chosen, the local commands/tests run, and include screenshots or screen recordings for UI changes.
5. **Ensure CI passes:** Confirm that build, test, and lint checks pass locally before requesting review.

---

## 9. Project-Specific Rules

Please follow these non-negotiable architectural and security rules across all contributions:

1. **100% Privacy-First (Zero Network Calls):**
   - SmartForms must **never** make external HTTP/fetch/XHR requests, load remote scripts, or send telemetry/analytics.
   - All user data must stay in `chrome.storage.local` (see [PRIVACY.md](PRIVACY.md) and [PRIVACY_POLICY.md](PRIVACY_POLICY.md)).

2. **Never Store or Suggest Sensitive Fields:**
   - Passwords, OTPs, CVVs, credit/debit card numbers, SSNs, Aadhaar/PAN numbers, API keys, tokens, and CAPTCHAs must never be saved or offered for autofill.
   - Any new field detection or save flow must respect `isSensitiveText()` and `isSensitiveElement()` in `src/shared/constants/sensitive.ts`.

3. **Trusted Types & Strict CSP Compatibility (No `innerHTML`):**
   - Websites like Google Docs and Google Forms enforce strict Trusted Types policies.
   - In content script UI (`src/content/ui/`), **never** use `innerHTML`, `outerHTML`, or `document.write` with strings. Always construct elements with `document.createElement()` and set text using `textContent`.

4. **Shadow DOM Encapsulation:**
   - All UI injected into host web pages (suggestion chips, save dialogs) must render inside the `#smartform-saver-shadow-host` Shadow DOM via `getShadowContainer()` in `src/content/ui/shadow-container.ts`.

5. **Framework-Safe Value Injection:**
   - When filling inputs programmatically in `src/content/autofill.ts`, use native property setters and dispatch `input`/`change` events so React, Angular, and Google Forms state listeners recognize the filled value.

6. **Manifest V3 & Minimal Permissions:**
   - Do not weaken `content_security_policy` (`script-src 'self'; object-src 'self'`) or add unnecessary permissions in `public/manifest.json`.

---

## 10. AI Policy

**AI-assisted contributions are allowed with restrictions:**

- **Allowed:** Using AI tools for brainstorming, explaining unfamiliar code, or drafting boilerplate and unit tests.
- **Required:**
  1. **Understand every line:** You must personally review and understand all submitted code and be able to explain your implementation decisions during PR review.
  2. **Verify locally:** Never submit untested AI output. Run `npm run build`, `npm run test`, `npm run lint`, and manually verify the extension in Chrome.
  3. **Follow project rules strictly:** AI tools often suggest `innerHTML`, `fetch`, or `any` types—make sure none of those violate SmartForms' Trusted Types, Privacy-First, or TypeScript strict rules.
  4. **No low-effort PR spam:** Generic, unreviewed, or off-topic AI-generated PRs will be closed immediately without review or WOCS points.
