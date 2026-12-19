# ACCESSPATH

**Every destination. A path everyone can take.**

ACCESSPATH is a real-time accessible campus navigation web application designed for wheelchair users, visitors with mobility needs, and campus accessibility coordinators. It replaces static campus PDFs with a dynamic, graph-based routing engine that strictly enforces step-free safety invariants and responds instantaneously to lift outages, entrance closures, and unverified pathway advisories.

---

## Problem Statement

Static campus maps cannot reflect real-time lift failures, entrance closures, maintenance barriers, or unverified accessible pathways. As a result, wheelchair users and visitors often encounter unexpected dead ends, confusing detours, or inaccessible staircases mid-journey.

## Solution

ACCESSPATH models a multi-floor university precinct as a live, undirected weighted graph where every room, lift landing, ramp, entrance, corridor, and staircase carries explicit accessibility and availability metadata. Routes are calculated dynamically with **Dijkstra's algorithm** over a strictly validated subgraph — **never** recommending stairs, closed connections, or unknown-accessibility edges.

---

## Key Features

- **Real Dijkstra Accessible Routing Engine (`src/engine/routing.ts`)**
  - Independent of the UI; reusable across CLI, tests, and web interfaces.
  - Strict safety filtering: excludes stairs, closed edges, and unknown/unverified edges.
  - Produces shortest route distance, estimated travel duration, turn count, lift usage, ramp usage, and plain-language step-by-step directions.
  - Computes multiple distinct **verified alternative routes** using single-edge blocking diversification.
  - Performs **blocker analysis** when a destination is unreachable, explaining exactly which closed lifts/entrances or excluded stairs prevent travel.
- **Interactive Architectural 2-Floor SVG Campus Map (`src/components/CampusMap.tsx`)**
  - Ground Floor (Level G) and First Floor (Level 1) rendered side-by-side with zero crossing overhead lift rails.
  - Floor switcher (`Both Floors`, `Level G`, `Level 1`), zoom controls (`+`, `−`, `Fit`), click-to-select origin/destination, animated emerald route path, hover tooltips, and accessible status legend.
- **Smart Closure Awareness & Route Reliability Labels**
  - Clear honesty-first labels (*Verified with current campus data*, *Verified detour — affected by temporary closure*, *No verified route available*) — no invented confidence percentages.
  - Instant invalidation and rerouting when any lift, entrance, or corridor closes.
- **Accessibility Coordinator Control Center (`src/components/CoordinatorPanel.tsx`)**
  - Searchable, filterable status table of all campus connections.
  - Mark connections **Open**, **Closed**, or **Unknown** with custom reasons and automatic expiry presets (1 min test, 15 min, 1 h, 2 h, custom datetime, or until cleared).
  - Safety-locked staircases cannot be marked step-free even by coordinators.
  - Confirmation dialogs for destructive restore and reset operations.
- **Persistent Real-Time Sync (`src/services/persistence.ts`)**
  - Coordinator overrides are stored separately from the immutable baseline graph in `localStorage` (`accesspath_edge_overrides_v1`).
  - Automatic schema validation recovers cleanly from corrupted storage entries.
  - Automatic expiry watcher restores connections to baseline once temporary closures elapse.
  - Live cross-tab sync via the browser `storage` event.
- **Hackathon Demo Scenarios (`src/services/demoScenarios.ts`)**
  - One-click switchers that mutate **actual graph edges** fed into Dijkstra's algorithm:
    1. **Normal Campus** — Both lifts open; shortest route via East Lift (`104 m`).
    2. **East Lift Closed** — East Lift unavailable; reroutes dynamically via West Lift (`146 m`).
    3. **Both Lifts Closed** — Zero valid routes; stairs strictly excluded; full blocker explanation shown.
- **Accessibility-First UI**
  - High-contrast deep forest green (`#0D4A38`) and warm white (`#FAF9F6`) palette.
  - Keyboard-navigable SVG rooms and controls, skip link, visible focus rings, ARIA labels, `aria-live` announcements, and text labels paired with every status color.
  - Respects `prefers-reduced-motion`.

---

## Technology Stack

- **React 19** + **TypeScript** (strict mode)
- **Vite 6** (fast dev server & static production build)
- **Tailwind CSS v4**
- **Lucide React** (consistent iconography)
- **Custom SVG** architectural floor plan & route visualization
- **Vitest** (automated unit & invariant testing)
- **LocalStorage** (client-side override persistence — zero paid APIs or keys required)

---

## Project Architecture

```text
src/
├── types/
│   └── campus.ts              # Strict TypeScript domain models
├── data/
│   └── campusGraph.ts         # Synthetic 2-floor campus nodes, orthogonal edge geometry & baseline state
├── engine/
│   ├── accessibility.ts       # Hard accessibility invariants, expiry check & route edge validator
│   ├── routing.ts             # Pure Dijkstra engine, alternative routes, blocker analysis & directions
│   └── __tests__/
│       └── routing.test.ts    # 17 automated Vitest tests (16 labeled scenarios + exhaustive pair invariant)
├── services/
│   ├── persistence.ts         # Safe LocalStorage load/save/clear, validation & expiry pruning
│   ├── coordinator.ts         # Pure override mutation helpers & live graph stats
│   └── demoScenarios.ts       # 3 real graph-mutating demo scenarios
├── components/
│   ├── Header.tsx             # Brand identity, view switcher & live campus status indicators
│   ├── CampusMap.tsx          # Interactive 2-floor SVG floor plan, zoom/floor controls & legend
│   ├── RoutePlanner.tsx       # Origin/destination selectors, swap, CTA, quick journeys & live stats
│   ├── RouteResultPanel.tsx   # Verification badge, metrics, alternatives, directions & blocker card
│   ├── CoordinatorPanel.tsx   # Searchable/filterable coordinator table, status modals & reset flow
│   ├── DemoScenariosBar.tsx   # Live hackathon demo switcher
│   ├── ConfirmDialog.tsx      # Accessible confirmation modal
│   └── ToastContainer.tsx     # Accessible aria-live toast notifications
├── App.tsx                    # Top-level state orchestration, auto-expiry timer & cross-tab sync
├── index.css                  # Tailwind v4 design tokens, focus rings & motion-safe animations
└── main.tsx                   # React entrypoint
```

---

## Routing Algorithm

`findAccessibleRoute(graph, originId, destinationId)`:

1. Validates origin and destination IDs (handles `invalid-location` and `same-origin-destination` cleanly).
2. Filters the undirected edge list strictly with `isEdgeAccessible(edge)`:
   - `edge.connectionType !== 'stairs'`
   - `edge.availabilityStatus === 'open'`
   - `edge.accessibilityStatus === 'verified-step-free'`
   - finite non-negative distance
3. Executes **Dijkstra's algorithm** weighted by meter distance over the filtered adjacency map.
4. If unreachable, runs `analyzeBlockers()` to identify critical closed lifts/entrances, unverified edges, and excluded staircases while returning `status: 'no-route'` with empty path arrays.
5. If reachable, generates up to 3 distinct verified simple routes via single-edge blocking diversification and verifies every edge of every returned option with `validateRouteEdges()`.
6. Detects whether active closures forced a detour compared to the open step-free baseline and attaches a plain-language detour warning when applicable.

---

## Getting Started

### Prerequisites
- Node.js 18+ and npm

### Installation

```bash
npm install
```

### Run Development Server

```bash
npm run dev
```

Open the local URL printed by Vite (default: `http://localhost:5173`).

### Run Automated Tests

```bash
npm run test
```

### Build for Production

```bash
npm run build
npm run preview
```

---

## Demo Scenario Walkthrough (for Judges)

1. Start on **Campus Map** — default journey is **Main Entrance → Main Library**.
2. Click **Normal Campus** → observe verified shortest route via **East Lift** (`104 m`, `~2 min`), plus verified alternatives (via Central Atrium `110 m`, via West Lift `146 m`). Notice **Central Grand Stairs** and **East Courtyard Side Path (Unverified)** are visibly excluded.
3. Click **East Lift Closed** → East Lift turns crimson (`CLOSED`), route automatically invalidates and recalculates via **West Lift** (`146 m`, `~3 min`), detour banner explains the hydraulic maintenance closure.
4. Click **Both Lifts Closed** → both lifts turn crimson, **no route line** is drawn, stairs are **never** suggested, and the No-Route alert lists both critical lift blockers.
5. Switch to **Coordinator Mode** → search, filter, close or mark any corridor **Unknown** with an expiry preset (try `1 min (test)` to watch auto-expiry restore the path), reload the page to confirm LocalStorage persistence, or click **Reset all to baseline**.

---

## Limitations

- Uses a **synthetic 2-floor campus dataset** designed for demonstration and evaluation rather than live university CAD/BIM feeds.
- Persistence is browser-local via `localStorage` (syncs across tabs in the same browser, not across separate devices without a backend API).
- Duration estimates use a steady wheelchair travel pace (`~58 m/min`) plus lift wait allowance and do not factor live elevator queue traffic.
- Single-edge blocking diversification works fast and reliably on campus-scale graphs but does not implement full generalized Yen's algorithm for arbitrary `K`.

## Future Improvements

- Connect to live IoT elevator telemetry and campus facilities maintenance APIs via WebSockets.
- Add multi-profile mobility preferences (e.g., power wheelchair turning radius, low-sensory route preference, avoid steep outdoor ramps in bad weather).
- Support indoor turn-by-turn audio cues and screen-reader route walkthrough mode.
- Add QR-code deep links at campus entrances to launch pre-populated starting locations instantly.
