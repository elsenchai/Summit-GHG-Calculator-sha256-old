# Summit GHG Calculator

Zero-dependency static web app for estimating event/summit greenhouse gas (GHG) emissions across Scopes 1, 2, and 3. It offers two modes: a **Tier 1 low-data screening** (six inputs → estimate) and a **Tier 2 detailed activity calculator** — both built for auditability, offline-friendly browser execution, and deterministic unit-tested math.

> **Status:** `v2.0` framework live with **placeholder** emission factors (`DRAFT-PLACEHOLDER-2026`) and **placeholder** Tier-1 surrogate constants (`DRAFT-PLACEHOLDER`). Replace `data/factors.json` and `data/tier1.json` with supervisor-approved values before academic or reporting use.

## Launch

| Action | Link / Command |
| :--- | :--- |
| **Open Live App** | [Launch on GitHub Pages](https://elsenchai.github.io/Summit-GHG-Calculator/) |
| **CI Test Status** | [![Verify GHG Engine](https://github.com/elsenchai/Summit-GHG-Calculator/actions/workflows/ci.yml/badge.svg)](https://github.com/elsenchai/Summit-GHG-Calculator/actions/workflows/ci.yml) |
| **Emission Factors** | [`data/factors.json`](./data/factors.json) |
| **Tier-1 Constants** | [`data/tier1.json`](./data/tier1.json) |
| **Math Engine** | [`src/engine.js`](./src/engine.js) |

## Modes

- **Tier 1 — Quick Screening:** estimate a footprint from six low-data inputs — expected headcount, delegate origin shares, duration, host region, budget tier, and target interaction level. Produces total `tCO2e`, `kgCO2e/participant-day`, `kgCO2e/presentation`, an organiser-controlled vs delegate-induced (`Eorg`/`Edel`) split, a Scope 1/2/3 split, per-category charts, and an equity/accessibility readout.
- **Tier 2 — Detailed:** the activity-level calculator (transport, accommodation, venue energy, catering, waste) with JSON/CSV export and print-to-PDF.

## Quick Start (Local)

No `npm install` needed (zero external packages).

**Run unit tests** (requires Node.js with `node:test`, CI runs Node 22):

```bash
npm test
```

**Run lint** (syntax, JSON, and DOM-ID consistency):

```bash
npm run lint
```

**Build the offline single-file app** (produces `dist/calculator.html`):

```bash
npm run build
```

**Preview in browser** (required because ES modules and `fetch(...)` are blocked on `file://` URLs):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

### Tier 1 Smoke-Test Input

| Field | Value |
| :--- | :--- |
| Expected headcount | `100` |
| Duration (days) | `3` |
| Host region | `Asia` |
| Budget tier | `Standard` |
| Target interaction | `Fully in-person` |
| Origin shares (%) | Local `20` / Regional `30` / Intercontinental `50` |
| **Expected Total** | **`144.702 tCO2e`** (`482.34 kg / participant-day`) |
| **Expected Scope Split (kg)** | `Scope 1: 0` / `Scope 2: 1500` / `Scope 3: 143202` |

### Tier 2 Smoke-Test Input

Verify the detailed calculator matches `tests/engine.test.js` using the default placeholder dataset:

| Field | Value |
| :--- | :--- |
| Attendees | `100` |
| Venue Grid Electricity (`kWh`) | `1000` |
| Attendee Flights, Economy (`passenger-km`) | `20000` |
| **Expected Total** | **`3.5 tCO2e`** (`35 kg / attendee`) |
| **Expected Scope Split (kg)** | `Scope 1: 0` / `Scope 2: 500` / `Scope 3: 3000` |

## Offline Download

Run `npm run build` to bundle `src/engine.js`, `src/app.js`, `data/factors.json`, and `data/tier1.json` into a single self-contained `dist/calculator.html`. Open that file directly via `file://` (double-click it) — no web server, network, or `node_modules` required. The CI workflow also uploads `dist/calculator.html` as the `offline-calculator` artifact on every run.

## Architecture

The math, data, and UI are strictly decoupled so emission factors can be audited or updated without touching calculation code:

```text
Summit-GHG-Calculator/
├── .github/workflows/ci.yml   # npm test + npm run lint + npm run build on Node 22, uploads artifact
├── .nojekyll                  # Serves static files directly on GitHub Pages
├── build.mjs                  # Zero-dep bundler -> dist/calculator.html (offline)
├── lint.mjs                   # Zero-dep lint: syntax, JSON, DOM-ID consistency
├── data/factors.json          # Tier-2 emission factors, units, scopes, citations
├── data/tier1.json            # Tier-1 surrogate constants (DRAFT placeholder)
├── src/engine.js              # Pure GHG math: calculateSummitGHG + screenTier1 (zero DOM)
├── src/app.js                 # UI bindings, Tier-1/Tier-2, SVG charts, CSV/JSON export
├── tests/engine.test.js       # Tier-2 math, error-guard & factors schema tests
├── tests/tier1.test.js        # Tier-1 math, error-guard & tier1 schema tests
├── index.html                 # Single-page static UI + @media print PDF layout
├── package.json               # ES module mode + test/lint/build scripts (0 deps)
└── README.md
```

### Design Guarantees

* **Fail-closed engine:** Rejects negative/`NaN` quantities, non-integer attendees/headcount, unknown or prototype keys (`Object.hasOwn`), invalid scopes, and invalid factor values rather than silently producing wrong totals.
* **Leak-safe UI:** Uses parent event delegation, `DocumentFragment` + `replaceChildren()`, and `URL.revokeObjectURL()` cleanup for exported files.
* **CSV safety:** Prefixes cells starting with `=`, `+`, `-`, `@`, tab, or carriage return to block spreadsheet formula injection.
* **Offline-ready:** `build.mjs` emits a single HTML file with no external scripts or module tags, safe to open on `file://`.
