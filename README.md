# BedFlow — Discharge & Bed Turnover Command Center

A demo-ready web app a hospital bed-management team could use to speed up discharges and cut bed turnover time. Everything runs client-side from a **seeded, deterministic simulation** of a 120-bed hospital. **All data is synthetic** (a "Demo data" badge is always visible).

```bash
npm install && npm run dev      # open http://localhost:5173
```

| Command               | What it does                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`         | Start the app (no backend, no setup)                                                         |
| `npm run build`       | Type-check and produce a production build                                                    |
| `npm test`            | Vitest unit tests (simulation, metrics, forecast)                                            |
| `npm run lint`        | ESLint (strict TypeScript, no `any`)                                                         |
| `npm run format`      | Prettier                                                                                     |
| `npm run screenshots` | Regenerate `docs/screenshots/*` with Playwright (run `npx playwright install chromium` once) |

## Screenshots

|                                                           |                                                          |
| --------------------------------------------------------- | -------------------------------------------------------- |
| ![Command Center](docs/screenshots/01-command-center.png) | ![Bed drawer](docs/screenshots/02-bed-drawer.png)        |
| ![Pipeline](docs/screenshots/03-discharge-pipeline.png)   | ![Analytics](docs/screenshots/04-turnover-analytics.png) |
| ![Forecast](docs/screenshots/05-forecast-what-if.png)     | ![EVS](docs/screenshots/06-evs-queue.png)                |
| ![Surge](docs/screenshots/07-ed-surge.png)                | ![Dark](docs/screenshots/08-dark-mode.png)               |
| ![Palette](docs/screenshots/09-command-palette.png)       | ![Wall](docs/screenshots/10-wall-display.png)            |

## Screens

1. **Command Center**: 8 KPI cards (count-up, sparkline, trend vs 24 h, target bar), live bed board with rich tooltips, state legend filter and a timeline drawer, alert strip, activity feed.
2. **Discharge Pipeline**: drag-and-drop kanban (Pending → Ready → Transport arranged → Left), barrier chips, expected time, priority score, filters, _Expedite_ with toast, before-noon ring.
3. **Turnover Analytics**: stacked phase bars per unit, hour × weekday heatmap, departures by hour with the 11:00 target line, barrier Pareto, sortable slowest-cycles table, date range (presets + custom), CSV export and print-to-PDF.
4. **Forecast & What-If**: 24 h discharges vs admissions and projected free beds; sliders for EVS staff, before-noon %, transport delay with live projected turnover, boarding and occupancy; rule-based recommendations.
5. **EVS Queue**: tasks ranked by ED wait + unit demand + time dirty; assign, start, finish with live timers; crew panel, staffing stepper, auto-dispatch toggle.

Also: a floating **assistant chatbot** powered by Hugging Face (Llama 3.1 8B): it replies to anything and also knows the live hospital state (`src/sim/context.ts`). It needs a free Hugging Face token: put `VITE_HF_TOKEN=hf_...` in a git-ignored `.env` (see `.env.example`) or paste it once in the chat's key menu (stored in localStorage). Without a token it falls back to instant keyword answers for hospital questions. Note: a token in the browser is visible to that browser's user, so for a shared deployment proxy the call through a server; light/dark themes, Cmd+K palette (screens, units, beds, actions), `?` shortcuts overlay, 5-step first-load tour, wall-display mode (fullscreen, cycles Command → Pipeline → Analytics every 20 s), skeleton loaders, error boundary state, reduced-motion support, colour-blind-safe status (every state has an icon; delays get stripes + pulse).

## Architecture

```mermaid
flowchart LR
  subgraph sim [src/sim — pure TypeScript, no React]
    RNG[rng.ts seeded PRNG] --> ENG[engine.ts tick + actions]
    CONST[constants.ts units, barriers, profiles] --> ENG
    ENG --> MET[metrics.ts KPIs, alerts, aggregates]
    MET --> FC[forecast.ts forecast, what-if, rules]
  end
  ENG -->|immutable SimState| STORE[store/useStore.ts Zustand]
  STORE --> PAGES[pages/*: Command, Pipeline, Analytics, Forecast, EVS]
  STORE --> SHELL[Sidebar, Topbar, Drawer, Palette, Tour, Wall]
  MET --> PAGES
  FC --> PAGES
```

- `createSim(seed)` warms up 21 simulated days (≈1,000 completed bed cycles) so analytics have real history, then goes live at 08:30.
- `tick(state, minutes)` returns a new state; a `setInterval` in `App` advances it. **1× = one simulated minute per real second**, 10× and 60× scale that.
- Patterns: orders peak 08–12, departures lag (barriers + transport) into the afternoon, admissions peak midday–evening, delays are log-normal (long tail). _Trigger ED surge_ adds 10 boarders and 2.6× demand for 4 h.

## Metric definitions

| Metric                     | Definition                                                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bed turnover               | patient left → next patient arrived. Phases: waiting for cleaning (left → clean start), cleaning, waiting for assignment (clean done → assigned), incoming transit (assigned → arrived) |
| Order → departure          | discharge order written → patient leaves the bed                                                                                                                                        |
| Discharged before noon     | share of departures before 12:00 (rolling 3 days on KPI; today in Pipeline). Target 40%; 11:00 line marks the order/departure goal                                                      |
| ED boarding                | admitted ED patients waiting for an inpatient bed (count, avg/longest wait)                                                                                                             |
| Occupancy                  | beds with a patient (occupied, discharge ordered, awaiting pickup) ÷ non-blocked beds                                                                                                   |
| Predicted discharges today | left so far + in-flight cases expected today + expected new orders from the current census that leave before midnight                                                                   |
| EVS utilization            | cleaners on a task ÷ cleaners on shift                                                                                                                                                  |
| Priority score             | cases: unit demand, ED wait, time since order. Cleaning tasks: ED wait·0.8 + demand·18 + age·0.6                                                                                        |

The what-if model is intentionally simple and explainable (queueing load at the peak hour); see `src/sim/forecast.ts`. Tests assert monotonicity (more staff never raises turnover, etc.).

## Production integration

See [`docs/workflow-and-integration.md`](docs/workflow-and-integration.md) for the real-world workflow this models and how HL7 v2 / FHIR ADT feeds would plug in.

## Tech

React 18 + TypeScript (strict) + Vite, Tailwind CSS, Radix primitives (shadcn-style components), Recharts, Framer Motion, lucide-react, Zustand, sonner, Vitest, ESLint, Prettier, Playwright.
