<div align="center">

# SmartForms

**A privacy-first, intelligent Chrome extension that detects form fields, saves your inputs locally, and suggests instant autofill—even on heavily obfuscated web forms.**

[![CI](https://github.com/aasif-10/SmartForms/actions/workflows/ci.yml/badge.svg)](https://github.com/aasif-10/SmartForms/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

---

## 1. What SmartForms Does

**SmartForms** (SmartForm Saver) is a Manifest V3 Chrome extension that removes the friction of filling out repetitive web forms. It scans standard HTML forms as well as dynamically rendered and obfuscated DOMs (such as Google Forms), identifies what each field is asking for using a multi-level semantic classifier, and lets you reuse saved values with a single click or keystroke.

Key capabilities include:

- **5-Level Cascading Field Classification:** Resolves field intent via custom user/domain overrides, exact taxonomy matches, aliases, HTML `autocomplete` attributes, weighted metadata signals (`label`, `aria-label`, `placeholder`, `name`, `id`, nearby text), and fuzzy matching (Levenshtein similarity + token overlap), plus smart name disambiguation (`full_name` ↔ `first_name` / `last_name`).
- **Contextual Save & Autofill Prompts:** Watches for new values on form blur/change, prompts to save non-sensitive inputs, and displays keyboard-accessible autofill suggestion chips when you focus a field.
- **Pause on specific websites:** In Settings, add a hostname to Paused websites. The entry covers that hostname and its subdomains. Reload affected tabs after adding or removing an entry.
- **Shadow DOM & Trusted Types Safe UI:** Renders suggestion chips and save dialogs inside an isolated Shadow DOM (`#smartform-saver-shadow-host`) using manual DOM construction (no `innerHTML`), preventing CSS collisions and CSP/Trusted Types crashes on Google properties.
- **100% Offline & Privacy-First:** Stores all data locally via `chrome.storage.local` with **zero** external network requests or telemetry, and actively blocks sensitive fields (passwords, OTPs, CVVs, credit cards, SSNs, tokens, CAPTCHAs).
- **Full Management Experience:** Includes a React-based extension **Popup**, a full-page **Options** dashboard, an **Onboarding** guide on install, JSON **Import/Export**, and local data clearing.

---

## 2. Why SmartForms Matters

Repetitive form filling wastes time across university portals, job applications, event registrations, and Google Forms. Existing browser autofill tools fall short in two major ways:

1. **Obfuscated and non-standard forms break built-in autofill:** Platforms like Google Forms generate cryptic element names/IDs and progressive DOM sections that standard browser heuristics fail to recognize, while academic and regional fields (e.g., `register_number`, `student_id`, `college`, `department`, `blood_group`, `father_name`) are rarely supported out of the box.
2. **Privacy shouldn't require trusting cloud servers:** Many form-filling extensions sync personal information to remote backends or inject third-party scripts. SmartForms keeps 100% of your data on your own device and enforces strict sensitive-field filtering by design.

---

## 3. Technologies Used

- **Extension Platform:** Chrome Extensions Manifest V3 (`chrome.storage.local`, Service Worker, Content Scripts, Shadow DOM)
- **UI Framework:** [React 18](https://react.dev/) (Popup, Options, and Onboarding pages)
- **Language:** [TypeScript 5](https://www.typescriptlang.org/) (strict mode)
- **Build & Bundling:** [Vite 6](https://vitejs.dev/) & Rollup (multi-entry build for `popup`, `options`, `onboarding`, `background`, and `content`)
- **Styling:** Vanilla CSS (`sf-` prefixed design system + encapsulated Shadow DOM styles)
- **Testing:** [Vitest](https://vitest.dev/), `jsdom`, and [Testing Library](https://testing-library.com/)
- **Linting & CI:** ESLint 8 (`@typescript-eslint`) and GitHub Actions (`.github/workflows/ci.yml`)

---

## 4. How to Install and Run Locally

### Prerequisites

- [Node.js](https://nodejs.org/) **v20+** and `npm`
- [Google Chrome](https://www.google.com/chrome/) (or any Chromium-based browser supporting Manifest V3)

### Setup & Build

1. **Clone the repository:**
   ```bash
   git clone https://github.com/aasif-10/SmartForms.git
   cd SmartForms
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Build the extension:**
   ```bash
   npm run build
   ```
   For active development with automatic rebuilds on file changes:
   ```bash
   npm run dev
   ```

4. **Load the extension in Chrome:**
   - Open `chrome://extensions/` in Chrome.
   - Enable **Developer mode** (top-right toggle).
   - Click **Load unpacked** and select the generated `dist/` directory.

5. **Test locally:**
   - Open `test-forms/index.html` in Chrome (or visit any web form / Google Form) to test field detection, save prompts, and autofill suggestions.
   - Run the automated checks:
     ```bash
     npm run typecheck   # TypeScript strict check
     npm run test        # Vitest unit & component tests
     npm run lint        # ESLint checks
     ```

---

## 5. Where Contributors Should Start

If you are new to SmartForms, follow this path to get oriented quickly:

1. **Read the guidelines:** Start with [CONTRIBUTING.md](CONTRIBUTING.md) for setup details, issue assignment rules, coding conventions, testing requirements, PR guidelines, and project-specific rules (including Privacy-First and Trusted Types rules).
2. **Understand the repository layout:**
   - [`src/shared/`](src/shared/) — Core types, field taxonomy (`constants/taxonomy.ts`), sensitive field blocklist (`constants/sensitive.ts`), 5-level classifier (`classifier/field-classifier.ts`), and Chrome storage wrappers (`storage/chrome-storage.ts`).
   - [`src/content/`](src/content/) — Page-level field detection (`field-detector.ts`), `MutationObserver` (`observer.ts`), autofill value injection (`autofill.ts`), save prompt logic (`save-prompt.ts`), and Shadow DOM UI (`ui/`).
   - [`src/background/`](src/background/service-worker.ts) — Central MV3 message router handling storage and settings operations.
   - [`src/popup/`](src/popup/), [`src/options/`](src/options/), [`src/onboarding/`](src/onboarding/) — React 18 interfaces for managing saved values, settings, and user onboarding.
   - [`src/__tests__/`](src/__tests__/) — Vitest unit and component tests.
   - [`test-forms/index.html`](test-forms/index.html) — Local HTML test form for manual verification.
3. **Request an issue before coding:** Comment on an open, unassigned issue and wait for maintainer approval/assignment before starting work.

---

## 6. Where Contributors Can Find Issues

All tasks, bug reports, and feature ideas are tracked on the [**GitHub Issues page**](https://github.com/aasif-10/SmartForms/issues).

Issues are organized using exact difficulty labels so you can find tasks suited to your experience level:

| Label | Meaning | Best For | WOCS Points |
| :--- | :--- | :--- | :--- |
| **`level 1`** | **Beginner-friendly** | Simple changes, documentation, taxonomy/alias additions, or focused unit tests | 2 pts |
| **`level 2`** | **Moderate complexity** | Popup/options features, detector heuristics, accessibility, or storage updates | 5 pts |
| **`level 3`** | **Complex contributions** | Core engine architecture, complex DOM/framework edge cases, or multi-module workflows | 11 pts |

Browse open issues by level:
- [Level 1 — Beginner-friendly](https://github.com/aasif-10/SmartForms/issues?q=is%3Aissue+is%3Aopen+label%3A%22level+1%22)
- [Level 2 — Moderate complexity](https://github.com/aasif-10/SmartForms/issues?q=is%3Aissue+is%3Aopen+label%3A%22level+2%22)
- [Level 3 — Complex contributions](https://github.com/aasif-10/SmartForms/issues?q=is%3Aissue+is%3Aopen+label%3A%22level+3%22)

---

## WOCS 2026 & AI Policy

- **WOCS 2026 Contributors:** Make sure you register at the [WOCS Website](https://woc.codesocial.tech), follow all issue labels and guidelines in [CONTRIBUTING.md](CONTRIBUTING.md), and join the SmartForms project forum in the `#find-a-project` channel on the [Code Social Discord](https://discord.gg/MSTNyRSPYW) for discussions and updates. Merged PRs are evaluated using the `wocs` label paired with one difficulty label (`level 1`, `level 2`, or `level 3`)—track standings on the [WOCS Leaderboard](https://woc.codesocial.tech/leaderboard).
- **AI Policy (Allowed with Restrictions):** AI coding assistants may be used to help brainstorm or draft code, **provided** you understand every line you submit, test all behavior locally (`npm run build`, `npm run test`, `npm run lint`, and Chrome verification), and strictly follow SmartForms' privacy, sensitive-field, and Trusted Types rules. See [CONTRIBUTING.md](CONTRIBUTING.md#10-ai-policy) for full details.

---

## Privacy & License

- **Privacy Policy:** See [PRIVACY.md](PRIVACY.md) and [PRIVACY_POLICY.md](PRIVACY_POLICY.md).
- **License:** Distributed under the MIT License. See [LICENSE](LICENSE) for details.
