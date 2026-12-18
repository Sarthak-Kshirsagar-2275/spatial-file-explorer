# Spatial File Explorer

An interactive 3D codebase constellation visualizer with surgical observatory precision, pairing a full-viewport Three.js hierarchical dependency graph with whisper-quiet edge-anchored HUD controls and on-demand blast-radius inspection.

## User Review & Critical Decisions

> [!IMPORTANT]
> All Phase 1 preferences are locked in below. One technical packaging choice is flagged for confirmation before implementation.

- **Confirmed — Distinct Sample Constellations**: Each sample chip (`three.js`, `express`, `syllabus-explainer`) loads its own dedicated 35-file codebase dataset with realistic JS, TS, Python, and C++ files, byte sizes, line counts, code snippets, and directed dependency links.
- **Confirmed — Hierarchical Depth Rings**: Nodes are organized into concentric, elevation-stratified orbital rings according to their dependency depth (entrypoints at the core/apex, mid-tier modules in middle rings, leaf utilities along outer rings) so architectural flow reads clearly in 3D space.
- **Confirmed — Focused & Direct Neighbor Labels**: Floating 3D-projected file name labels appear exclusively for the actively selected file and its immediate incoming/outgoing neighbors (with hover showing a cursor-tracked tooltip), keeping the rest of the constellation uncluttered.
- **Technical Decision — Bundled Three.js vs. External CDN**: Bundling `three` cleanly via Vite's module pipeline is recommended over an external CDN `<script>` tag so WebGL works reliably in offline or sandboxed preview environments without external network failures, while keeping the codebase 100% clean Vanilla TypeScript/JavaScript + HTML + CSS (no React runtime overhead).

---

## 1. Overview & Core Concept

- **What It Does**: Transforms a repository's file tree and import graph into an interactive 3D starfield of files arranged by dependency depth. Users can orbit, zoom, pan, hover to preview local connections, click or search (`⌘K`) to fly the camera to any file, isolate its incoming/outgoing blast radius, and inspect mock syntax-highlighted source code.
- **Target Audience**: Software engineers, architects, and technical leads exploring unfamiliar codebases, tracing module coupling, and auditing dependency depth.
- **Key Value**: Allocates 80% of the viewport to unobstructed 3D spatial comprehension, 15% to active blast-radius isolation, and only 5% to quiet edge-pinned HUD controls.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **State A — Landing / Empty State (Zero Friction)**
   - The full-viewport 3D constellation drifts gently behind a subtle dark scrim so the spatial concept is immediately clear on arrival.
   - A borderless centered overlay presents the headline (*Spatial File Explorer*), an interactive **Drop Folder / Paste GitHub URL** input pill (accepting URL entry + `Enter`, folder drop, or directory picker), and three **Try a Sample Repo** chips (`three.js`, `express`, `syllabus-explainer`).
   - Selecting any sample chip or submitting a URL/folder smoothly dissolves the landing overlay and glides the camera into Explorer Mode.
2. **State B — Explorer Mode (Post-Load)**
   - **Top-Left**: Minimal breadcrumb (`repo-name / main`) with a subtle action to return to State A and switch repositories.
   - **Top-Center**: Compact `⌘K` search trigger. Clicking or pressing `Cmd+K` / `Ctrl+K` opens a floating command palette with instant filtering by filename, path, or extension and keyboard navigation; selecting a result flies the 3D camera to center that node and opens the Inspector Drawer.
   - **Bottom-Left**: A single compact floating pill containing `Reset View` (also bound to `R`), a `Legend` popover toggle (`.js/.ts`, `.py`, `.cpp/.h`, plus Incoming vs. Outgoing edge colors), and a `Controls` popover toggle (`Node Scale` and `Edge Opacity` sliders).
   - **Right Side (On-Demand Inspector Drawer)**: Hidden by default; slides in smoothly only on node click or `⌘K` selection. Displays the file path, extension indicator, tabular byte size & line count, clickable **Outgoing Imports** and **Incoming Dependents** lists (clicking any target smoothly flies the camera there and updates the drawer), a syntax-highlighted code preview tab, and a close (`×`) button.
   - **Hover vs. Click vs. Background**: Hovering shows a crisp cursor-tracked tooltip (filename + size) and previews direct edges; clicking locks the blast radius (unrelated nodes/edges dim to ~15% opacity), displays focused + neighbor 3D labels, flies the camera, and opens the drawer; clicking empty space clears selection, closes the drawer, and restores full graph opacity.

### Visual Identity & Theme

- **Aesthetic Direction**: Calm, surgical astronomical observatory instrument—inspired by Linear and Raycast. Zero purple/pink gradients, zero neon glow borders, zero pulsing dots, and zero top metric cards.
- **Color Palette & Mood**:
  - *Canvas Background & Fog*: Matte deep obsidian (`#0B0D12`).
  - *HUD Surfaces*: Translucent dark slate (`rgba(15, 18, 25, 0.88)`) with crisp hairline borders (`1px solid rgba(255, 255, 255, 0.08)`), avoiding GPU-stalling CSS `backdrop-filter` over the WebGL canvas.
  - *Chrome Typography*: Neutral off-white (`#F4F4F5`) and muted slate (`#A1A1AA`) so color carries semantic meaning solely inside the 3D graph and legend.
  - *Semantic Graph Palette*: Sky Blue (`#38BDF8`) for `.js`/`.ts`, Warm Amber (`#F59E0B`) for `.py`, Emerald Teal (`#10B981`) for `.cpp`/`.h`; Cool Blue (`#38BDF8`) for outgoing imports and Warm Gold (`#FBBF24`) for incoming dependents.
- **Typography & Hierarchy**: `Inter` for clean UI labels paired with `JetBrains Mono` (`tabular-nums`) for file paths, byte sizes, line counts, code previews, and shortcut badges (`⌘K`, `R`).

### Interactive Feedback & Motion

- Frame-rate-independent exponential damping (`THREE.MathUtils.damp`) powers camera fly-to animations, reset-view transitions, and node/edge opacity transitions during blast-radius focus—and immediately yields if the user begins manual orbit/pan dragging.
- Subtle orbital depth-ring guides and gently curved 3D dependency arcs visually distinguish incoming vs. outgoing directionality without visual clutter.

---

## 3. Key Product Decisions & Trade-Offs

- **Pure Modular Vanilla TypeScript/JS + Three.js Engine**
  - *Chosen Approach*: Build the UI and 3D engine as clean, modular Vanilla ES modules without React state re-renders wrapping the WebGL canvas.
  - *Why*: Matches the requested lightweight HTML/CSS/Vanilla JS architecture, keeps the Three.js render loop isolated and jitter-free, and ensures immediate `<200ms` DOM HUD responsiveness.
  - *Alternatives Considered*: React + Three.js wrapper, which adds unnecessary reconciliation overhead when every UI element is an edge-anchored overlay or drawer.
- **3D-Projected Semantic DOM Labels for Focused + Neighbor Nodes**
  - *Chosen Approach*: Project 3D node world coordinates to 2D screen coordinates in a dedicated overlay layer solely for the active node and its direct dependents/dependencies.
  - *Why*: Keeps text razor-sharp at any zoom level using `JetBrains Mono`, avoids blurry WebGL canvas textures, and fulfills the focused-plus-neighbors visibility rule without overlapping label soup.
  - *Alternatives Considered*: Rendering 3D sprite billboards for all 35 nodes, which clutters the center of the constellation.
- **Software-WebGL Safe Rendering & Translucent Surfaces**
  - *Chosen Approach*: Detect software WebGL renderers to cap pixel ratio and pace frames cleanly, and style HUD panels with calibrated high-contrast `rgba(15, 18, 25, 0.88)` surfaces instead of heavy `backdrop-filter` blurs over WebGL.
  - *Why*: Prevents browser compositor stalls on GPU-less or virtualized displays while preserving the exact frosted obsidian aesthetic.

---

## 4. Technical Architecture & Data Strategy

### Architecture & Component Diagram

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Application State Store                       │
│   (mode: landing | explorer, activeRepo, selectedId, hoveredId,      │
│    searchOpen, activePopover, nodeScale, edgeOpacity)                │
└───────────────┬──────────────────────────────────┬───────────────────┘
                │                                  │
                ▼                                  ▼
┌───────────────────────────────┐  ┌───────────────────────────────────┐
│   3D Constellation Engine     │  │         HUD & Overlay Layer       │
│  ───────────────────────────  │  │  ───────────────────────────────  │
│  • Three.js WebGLRenderer     │  │  • State A Landing Overlay        │
│  • OrbitControls + Fly-To     │  │  • Top-Left Breadcrumb            │
│  • Hierarchical Depth Rings   │  │  • Top-Center ⌘K Command Palette  │
│  • Instanced / Group Nodes    │  │  • Bottom-Left Pill + Popovers    │
│  • Directed Curved Edges      │  │  • Hover Tooltip & 3D Labels      │
│  • Throttled Raycaster        │  │  • Right Inspector Drawer & Code  │
└───────────────┬───────────────┘  └───────────────┬───────────────────┘
                │                                  │
                └──────────────►◄──────────────────┘
                 World-to-Screen Projection & Events
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   Mock Repository Dataset Registry                    │
│  • three.js (35 files)  • express (35 files)  • syllabus (35 files)  │
│  • Custom Drop/URL Synthetic Adapter (maps input name -> 35-node set)│
└──────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **File Node Entity**: `id`, `name`, `path`, `extension` (`js` | `ts` | `py` | `cpp` | `h`), `sizeBytes`, `lineCount`, `depth` (0 to 3 for hierarchical ring placement), `outgoingIds[]`, `incomingIds[]`, and `codePreview` (realistic multi-line snippet).
- **Repository Dataset Entity**: `id`, `label`, `branch` (`main`), `files[35]`, and precomputed depth-ring coordinates with gentle angular spacing to prevent node overlap.
- **UI State**: Tracks `viewMode` (`landing` | `explorer`), `activeRepoId`, `customRepoName` (when entered via URL or folder drop), `selectedNodeId`, `hoveredNodeId`, `isSearchOpen`, `openPopover` (`none` | `legend` | `controls`), `nodeScale`, and `edgeOpacity`.

### Interactive Component & State Mapping

- **Landing Overlay (`State A`)**: Clicking a sample chip loads that repo's 35-file constellation and transitions `viewMode` to `explorer`; typing a GitHub URL and pressing `Enter` or dropping/selecting a folder extracts the repo/folder name for the breadcrumb and loads a matching polyglot constellation into `explorer`.
- **3D Canvas Interaction**: Throttled `pointermove` raycasting updates `hoveredNodeId` and cursor-tracked tooltip position while temporarily highlighting direct edges; `pointerdown`/`pointerup` distance check distinguishes orbit drags from clean clicks so clicking a node sets `selectedNodeId`, computes its blast radius, triggers smooth camera fly-to, and slides open the Inspector Drawer—while clicking empty space resets `selectedNodeId` to `null`.
- **Command Palette (`⌘K`)**: Keyboard shortcut (`Cmd/Ctrl+K`) or top-center pill click opens the modal, focuses the input, filters all 35 files live, supports `ArrowUp`/`ArrowDown`/`Enter`/`Escape`, and dispatches node selection + camera fly-to.
- **Bottom-Left Control Pill**: `Reset View` (`R` key) clears focus or re-centers the full constellation camera smoothly; `Legend` and `Controls` toggle mutually exclusive popovers anchored above the pill; `Node Scale` and `Edge Opacity` sliders update 3D mesh scales and line material opacities in real time without rebuilding geometry.
- **Right Inspector Drawer**: Renders live metadata for `selectedNodeId`, clickable neighbor chips that chain smooth camera fly-to transitions across the graph, a lightweight syntax-highlighted code viewer with line numbers, and a close button (`×`).
