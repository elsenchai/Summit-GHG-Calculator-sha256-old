# Summit GHG Calculator

Zero-dependency static web app for estimating event/summit greenhouse gas (GHG) emissions across Scopes 1, 2, and 3—built for auditability, offline-friendly browser execution, and deterministic unit-tested math.

> **Status:** `v2.0` framework live with **placeholder** emission factors (`DRAFT-PLACEHOLDER-2026`). Replace `data/factors.json` with supervisor-approved values before academic or reporting use.

## Launch

| Action | Link / Command |
| :--- | :--- |
| **Open Live App** | [Launch on GitHub Pages](https://elsenchai.github.io/Summit-GHG-Calculator/) |
| **CI Test Status** | [![Verify GHG Engine](https://github.com/elsenchai/Summit-GHG-Calculator/actions/workflows/ci.yml/badge.svg)](https://github.com/elsenchai/Summit-GHG-Calculator/actions/workflows/ci.yml) |
| **Emission Factors** | [`data/factors.json`](./data/factors.json) |
| **Math Engine** | [`src/engine.js`](./src/engine.js) |

## Quick Start (Local)

No `npm install` needed (zero external packages).

**Run unit tests** (requires Node.js with `node:test`, CI runs Node 22):

```bash
npm test
```

**Build the offline single-file app** (produces `dist/calculator.html`):

```bash
npm run build
```

**Preview in browser** (required because ES modules and `fetch('./data/factors.json')` are blocked on `file://` URLs):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

### Smoke-Test Input

Verify the UI matches `tests/engine.test.js` using the default placeholder dataset:

| Field | Value |
| :--- | :--- |
| Attendees | `100` |
| Venue Grid Electricity (`kWh`) | `1000` |
| Attendee Flights, Economy (`passenger-km`) | `20000` |
| **Expected Total** | **`3.5 tCO2e`** (`35 kg / attendee`) |
| **Expected Scope Split (kg)** | `Scope 1: 0` / `Scope 2: 500` / `Scope 3: 3000` |

## Offline Download

Run `npm run build` to bundle `src/engine.js`, `src/app.js`, and `data/factors.json` into a single self-contained `dist/calculator.html`. Open that file directly via `file://` (double-click it) — no web server, network, or `node_modules` required. The CI workflow also uploads `dist/calculator.html` as the `offline-calculator` artifact on every run.

## Architecture

The math, data, and UI are strictly decoupled so emission factors can be audited or updated without touching calculation code:

```text
Summit-GHG-Calculator/
├── .github/workflows/ci.yml   # Runs npm test + npm run build on Node 22, uploads artifact
├── .nojekyll                  # Serves static files directly on GitHub Pages
├── build.mjs                  # Zero-dep bundler -> dist/calculator.html (offline)
├── data/factors.json          # Isolated emission factors, units, scopes, citations
├── src/engine.js              # Pure GHG math (fail-closed validation, zero DOM)
├── src/app.js                 # UI bindings, CSV/JSON exports, print report
├── tests/engine.test.js       # Deterministic math, error-guard & schema tests
├── index.html                 # Single-page static UI + @media print PDF layout
├── package.json               # ES module mode + test/build scripts (0 deps)
└── README.md
```

### Design Guarantees

* **Fail-closed engine:** Rejects negative/`NaN` quantities, non-integer attendees, unknown or prototype keys (`Object.hasOwn`), and invalid scopes rather than silently producing wrong totals.
* **Leak-safe UI:** Uses parent event delegation, `DocumentFragment` + `replaceChildren()`, and `URL.revokeObjectURL()` cleanup for exported files.
* **CSV safety:** Prefixes cells starting with `=`, `+`, `-`, `@`, tab, or carriage return to block spreadsheet formula injection.
* **Offline-ready:** `build.mjs` emits a single HTML file with no external scripts or module tags, safe to open on `file://`.
