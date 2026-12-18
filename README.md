# Spatial File Explorer

**Explore any codebase as an interactive 3D constellation — right in your browser.**

Spatial File Explorer turns a local folder or public GitHub repository into a navigable 3D dependency map. Instead of clicking through nested file trees or guessing what breaks if you edit a core module, you can see your entire architecture at a glance: entrypoints at the apex, subsystems radiating outward by dependency depth, and live directional coupling between every file.

---

## What You Can Do

- **Drop a Local Folder (100% Private):** Drag and drop any project folder onto the landing screen or use the folder picker. Everything is read locally in your browser—your source code never leaves your machine.
- **Paste Any Public GitHub URL:** Enter `github.com/owner/repo` (or `owner/repo`) to fetch the repository tree and raw source files directly from GitHub.
- **Try Instant Sample Repos:** Explore `kanapath`, `vibeclean`, or `localeiq` with zero setup.
- **Trace Dependency Blast Radius:** Click any file node (or the hovering entrypoint label) to smoothly fly the camera in, highlight its outgoing imports (`→`) and incoming dependents (`←`), and dim unrelated modules.
- **Inspect Code & Connections:** Open the on-demand Inspector Drawer to jump between connected modules or read syntax-highlighted code previews (capped at 300 lines for smooth performance).
- **Navigate at Keyboard Speed:**
  - `⌘K` / `Ctrl+K` — Open the Command Palette to search and jump to any file
  - `R` — Reset the camera view
  - `Esc` — Dismiss overlays in order (Command Palette → Popovers → Inspector Drawer)

---

## How It Works Under the Hood

1. **Client-Side Ingestion:** Filters out `node_modules/`, `.git/`, `dist/`, `build/`, `.next/`, `coverage/`, lockfiles, and binary assets, normalizing up to 250 source files (`.js`, `.ts`, `.jsx`, `.tsx`, `.py`, `.cpp`, `.c`, `.h`, `.hpp`, `.css`, `.html`).
2. **Import Parser & Path Resolver:** Extracts static/dynamic ES/CommonJS imports, Python relative/dotted imports, and local C/C++ `#include "..."` directives, resolving internal repo-to-repo edges while ignoring external packages.
3. **Dynamic Hierarchical Layout:** Uses cycle-safe BFS from detected entrypoints (`main`, `index`, `app`, `server`, or zero-incoming roots) to assign depth rings, sizes nodes logarithmically by byte size, and clusters files by parent folder.
4. **GPU-Batched 3D Rendering:** Built with bundled `three` using `THREE.InstancedMesh` for nodes and `THREE.LineSegments` for curved dependency arcs.

---

## Local Development

**Prerequisites:** Node.js (v18+ recommended)

```bash
# Install dependencies
npm install --legacy-peer-deps

# Start the development server on http://localhost:3000
npm run dev

# Type-check and build for production
npm run lint
npm run build
```

---

## License

[MIT](LICENSE)
