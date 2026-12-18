import { AppState, FileNode, PopoverKind, RepoDataset } from '../types.ts';
import { formatBytes, getExtensionColorCss } from '../data/datasets.ts';
import { renderHighlightedCode } from '../engine/syntaxHighlight.ts';
import { ProjectedLabel } from '../engine/constellationScene.ts';

export interface HudCallbacks {
  onSelectSampleRepo: (repoId: string) => void;
  onSubmitGithubUrl: (rawInput: string) => void | Promise<void>;
  onSelectLocalFolder: (files: File[]) => void | Promise<void>;
  onDropLocalItems: (dataTransfer: DataTransfer) => void | Promise<void>;
  onClearIngestionError?: () => void;
  onReturnToLanding: () => void;
  onSelectNode: (nodeId: string | null, shouldFly?: boolean) => void;
  onResetView: () => void;
  onToggleSearch: (open: boolean) => void;
  onTogglePopover: (kind: PopoverKind) => void;
  onChangeNodeScale: (scale: number) => void;
  onChangeEdgeOpacity: (opacity: number) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class ExplorerHud {
  private root: HTMLElement;
  private callbacks: HudCallbacks;
  private dataset: RepoDataset;
  private state: AppState;
  private activeDrawerTab: 'connections' | 'code' = 'connections';
  private searchQuery = '';
  private searchActiveIdx = 0;

  // DOM References
  private landingOverlay!: HTMLElement;
  private urlInput!: HTMLInputElement;
  private folderInput!: HTMLInputElement;
  private folderPickBtn!: HTMLButtonElement;
  private dropZonePill!: HTMLElement;
  private repoSubmitBtn!: HTMLButtonElement;
  private ingestionStatusEl!: HTMLElement;

  private explorerChrome!: HTMLElement;
  private breadcrumbRepoEl!: HTMLElement;
  private breadcrumbBranchEl!: HTMLElement;

  private labelsLayer!: HTMLElement;
  private hoverTooltip!: HTMLElement;
  private tooltipNameEl!: HTMLElement;
  private tooltipSizeEl!: HTMLElement;

  private legendPopover!: HTMLElement;
  private controlsPopover!: HTMLElement;
  private legendBtn!: HTMLButtonElement;
  private controlsBtn!: HTMLButtonElement;
  private nodeScaleSlider!: HTMLInputElement;
  private nodeScaleValueEl!: HTMLElement;
  private edgeOpacitySlider!: HTMLInputElement;
  private edgeOpacityValueEl!: HTMLElement;

  private searchBackdrop!: HTMLElement;
  private searchInput!: HTMLInputElement;
  private searchResultsEl!: HTMLElement;
  private searchCountEl!: HTMLElement;

  private inspectorDrawer!: HTMLElement;
  private drawerExtDot!: HTMLElement;
  private drawerExtText!: HTMLElement;
  private drawerFilenameEl!: HTMLElement;
  private drawerPathEl!: HTMLElement;
  private drawerSizeEl!: HTMLElement;
  private drawerLinesEl!: HTMLElement;
  private drawerDepthEl!: HTMLElement;
  private tabConnectionsBtn!: HTMLButtonElement;
  private tabCodeBtn!: HTMLButtonElement;
  private drawerConnectionsPanel!: HTMLElement;
  private drawerCodePanel!: HTMLElement;
  private outgoingListEl!: HTMLElement;
  private incomingListEl!: HTMLElement;
  private outgoingCountEl!: HTMLElement;
  private incomingCountEl!: HTMLElement;
  private codeContentEl!: HTMLElement;
  private copyCodeBtn!: HTMLButtonElement;

  private contextWarningEl!: HTMLElement;

  constructor(root: HTMLElement, initialDataset: RepoDataset, initialState: AppState, callbacks: HudCallbacks) {
    this.root = root;
    this.dataset = initialDataset;
    this.state = { ...initialState };
    this.callbacks = callbacks;

    this.renderShell();
    this.bindEvents();
    this.syncState(this.state, this.dataset);
  }

  private renderShell(): void {
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);
    const shortcutLabel = isMac ? '⌘K' : 'Ctrl K';

    this.root.innerHTML = `
      <!-- 3D Projected Focus & Neighbor Labels Layer -->
      <div id="labels-layer" class="fixed inset-0 pointer-events-none overflow-hidden z-10"></div>

      <!-- Hover Cursor Tooltip -->
      <div id="hover-tooltip" class="fixed top-0 left-0 z-40 pointer-events-none opacity-0 transition-opacity duration-100 hud-surface-elevated rounded-md px-2.5 py-1.5 flex items-center gap-2.5">
        <span id="tooltip-name" class="font-mono-code text-xs text-[#F4F4F5] whitespace-nowrap"></span>
        <span class="text-[#52525B]" aria-hidden="true">·</span>
        <span id="tooltip-size" class="font-mono-code text-[11px] text-[#A1A1AA] tabular-nums whitespace-nowrap"></span>
      </div>

      <!-- WebGL Context Loss Fallback Banner -->
      <div id="webgl-warning" class="hidden fixed top-4 right-4 z-50 hud-surface-elevated rounded-lg px-3.5 py-2 text-xs text-[#F4F4F5]">
        WebGL context paused — waiting for graphics surface recovery.
      </div>

      <!-- STATE A: Landing / Empty Overlay -->
      <div id="landing-overlay" class="fixed inset-0 z-30 pointer-events-auto flex items-center justify-center px-6 bg-[#0B0D12]/55 hud-transition">
        <div class="w-full max-w-xl flex flex-col items-center text-center">
          <h1 class="text-4xl sm:text-5xl font-semibold tracking-tight text-[#F4F4F5] [text-wrap:balance]">
            Spatial File Explorer
          </h1>
          <p class="mt-3 text-sm sm:text-[15px] text-[#A1A1AA] max-w-md leading-relaxed">
            Inspect module hierarchies, directional coupling, and dependency blast radius in 3D space.
          </p>

          <!-- Drop Folder / Paste GitHub URL Input Pill -->
          <div id="drop-zone-pill" class="mt-8 w-full hud-surface-elevated rounded-full px-3 py-2 flex items-center gap-2 transition-colors focus-within:border-white/30">
            <button
              id="folder-pick-btn"
              type="button"
              title="Select local folder"
              class="shrink-0 w-9 h-9 rounded-full flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
              </svg>
            </button>
            <input id="folder-input" type="file" webkitdirectory directory multiple class="hidden" />

            <input
              id="repo-url-input"
              type="text"
              autocomplete="off"
              spellcheck="false"
              placeholder="Drop folder or paste GitHub URL (e.g. github.com/mrdoob/three.js)"
              class="w-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none font-mono-code px-1"
            />

            <button
              id="repo-submit-btn"
              type="button"
              title="Explore repository"
              class="shrink-0 h-9 px-4 rounded-full bg-[#F4F4F5] text-[#0B0D12] text-xs font-medium hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            >
              Explore
            </button>
          </div>

          <p id="ingestion-status" class="hidden mt-3 text-xs font-mono-code max-w-md min-h-[1rem]"></p>

          <!-- Sample Repo Quick Chips -->
          <div class="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span class="text-[#71717A] mr-1">Try a sample repo</span>
            <button data-sample-repo="kanapath" type="button" class="sample-chip hud-surface hover:border-white/25 hover:text-[#F4F4F5] text-[#A1A1AA] font-mono-code px-3 py-1.5 rounded-full transition-colors cursor-pointer whitespace-nowrap">
              kanapath
            </button>
            <button data-sample-repo="vibeclean" type="button" class="sample-chip hud-surface hover:border-white/25 hover:text-[#F4F4F5] text-[#A1A1AA] font-mono-code px-3 py-1.5 rounded-full transition-colors cursor-pointer whitespace-nowrap">
              vibeclean
            </button>
            <button data-sample-repo="localeiq" type="button" class="sample-chip hud-surface hover:border-white/25 hover:text-[#F4F4F5] text-[#A1A1AA] font-mono-code px-3 py-1.5 rounded-full transition-colors cursor-pointer whitespace-nowrap">
              localeiq
            </button>
          </div>
        </div>
      </div>

      <!-- STATE B: Quiet Edge-Anchored Explorer Chrome -->
      <div id="explorer-chrome" class="fixed inset-0 z-20 pointer-events-none opacity-0 hud-transition">
        <!-- Top-Left Breadcrumb -->
        <div class="fixed top-4 left-4 pointer-events-auto flex items-center gap-1 hud-surface rounded-lg px-3 py-1.5 text-xs">
          <button
            id="switch-repo-btn"
            type="button"
            title="Switch repository"
            class="flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer whitespace-nowrap"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M19 12H5"></path>
              <path d="m12 19-7-7 7-7"></path>
            </svg>
            <span id="breadcrumb-repo" class="font-mono-code font-medium text-[#F4F4F5]">kanapath</span>
          </button>
          <span class="text-[#52525B] px-0.5" aria-hidden="true">/</span>
          <span id="breadcrumb-branch" class="font-mono-code text-[#A1A1AA]">main</span>
        </div>

        <!-- Top-Center Command Palette Trigger -->
        <button
          id="open-search-btn"
          type="button"
          class="fixed top-4 left-1/2 -translate-x-1/2 pointer-events-auto hud-surface hover:border-white/20 rounded-lg px-3.5 py-1.5 flex items-center gap-3 text-xs text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer whitespace-nowrap"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"></circle>
            <path d="m21 21-4.3-4.3"></path>
          </svg>
          <span>Jump to file</span>
          <kbd class="font-mono-code text-[11px] text-[#71717A] border border-white/10 rounded px-1.5 py-0.5 leading-none">${shortcutLabel}</kbd>
        </button>

        <!-- Bottom-Left Floating Action Pill & Popovers -->
        <div class="fixed bottom-4 left-4 pointer-events-auto">
          <!-- Legend Popover -->
          <div id="legend-popover" class="hidden absolute bottom-12 left-0 w-64 hud-surface-elevated rounded-xl p-3.5 text-xs">
            <div class="text-[#F4F4F5] font-medium mb-2.5">Graph Semantics</div>
            <div class="space-y-2 text-[#A1A1AA]">
              <div class="flex items-center justify-between">
                <span class="flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full bg-[#38BDF8]"></span>
                  <span>JavaScript / TypeScript</span>
                </span>
                <span class="font-mono-code text-[11px] text-[#71717A]">.js .ts</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full bg-[#F59E0B]"></span>
                  <span>Python</span>
                </span>
                <span class="font-mono-code text-[11px] text-[#71717A]">.py</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="flex items-center gap-2">
                  <span class="w-2.5 h-2.5 rounded-full bg-[#10B981]"></span>
                  <span>C++ / Headers</span>
                </span>
                <span class="font-mono-code text-[11px] text-[#71717A]">.cpp .h</span>
              </div>
            </div>
            <div class="my-3 border-t border-white/[0.08]"></div>
            <div class="space-y-2 text-[#A1A1AA]">
              <div class="flex items-center justify-between">
                <span class="flex items-center gap-2">
                  <span class="w-4 h-[2px] bg-[#38BDF8] rounded-full"></span>
                  <span>Outgoing Imports</span>
                </span>
                <span class="font-mono-code text-[11px] text-[#71717A]">deps</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="flex items-center gap-2">
                  <span class="w-4 h-[2px] bg-[#FBBF24] rounded-full"></span>
                  <span>Incoming Dependents</span>
                </span>
                <span class="font-mono-code text-[11px] text-[#71717A]">callers</span>
              </div>
            </div>
          </div>

          <!-- Controls Popover -->
          <div id="controls-popover" class="hidden absolute bottom-12 left-0 w-64 hud-surface-elevated rounded-xl p-3.5 text-xs">
            <div class="text-[#F4F4F5] font-medium mb-3">Observatory Tuning</div>
            <div class="space-y-3.5">
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label for="node-scale-slider" class="text-[#A1A1AA]">Node Scale</label>
                  <span id="node-scale-value" class="font-mono-code text-[#F4F4F5] tabular-nums">1.00×</span>
                </div>
                <input id="node-scale-slider" type="range" min="0.6" max="1.8" step="0.05" value="1.0" class="observatory-slider" />
              </div>
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label for="edge-opacity-slider" class="text-[#A1A1AA]">Edge Opacity</label>
                  <span id="edge-opacity-value" class="font-mono-code text-[#F4F4F5] tabular-nums">24%</span>
                </div>
                <input id="edge-opacity-slider" type="range" min="0.05" max="0.85" step="0.01" value="0.24" class="observatory-slider" />
              </div>
            </div>
          </div>

          <!-- Single Compact Floating Action Pill -->
          <div class="hud-surface rounded-lg p-1 flex items-center gap-0.5 text-xs">
            <button
              id="reset-view-btn"
              type="button"
              class="px-2.5 py-1.5 rounded-md text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>Reset View</span>
              <kbd class="font-mono-code text-[10px] text-[#71717A] border border-white/10 rounded px-1 py-0.5 leading-none">R</kbd>
            </button>
            <div class="w-px h-4 bg-white/[0.08]" aria-hidden="true"></div>
            <button
              id="legend-toggle-btn"
              type="button"
              class="px-2.5 py-1.5 rounded-md text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
            >
              Legend
            </button>
            <div class="w-px h-4 bg-white/[0.08]" aria-hidden="true"></div>
            <button
              id="controls-toggle-btn"
              type="button"
              class="px-2.5 py-1.5 rounded-md text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
            >
              Controls
            </button>
          </div>
        </div>

        <!-- Floating Command Palette (⌘K) -->
        <div id="search-backdrop" class="hidden fixed inset-0 z-40 pointer-events-auto bg-[#0B0D12]/60 flex items-start justify-center pt-[14vh] px-4">
          <div class="w-full max-w-lg hud-surface-elevated rounded-xl overflow-hidden">
            <div class="flex items-center gap-2.5 px-4 py-3 border-b border-white/[0.08]">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#A1A1AA" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8"></circle>
                <path d="m21 21-4.3-4.3"></path>
              </svg>
              <input
                id="search-input"
                type="text"
                autocomplete="off"
                spellcheck="false"
                placeholder="Filter files by name, path, or extension..."
                class="w-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none font-mono-code"
              />
              <span id="search-count" class="font-mono-code text-[11px] text-[#71717A] tabular-nums whitespace-nowrap"></span>
            </div>
            <div id="search-results" class="max-h-72 overflow-y-auto observatory-scroll p-1.5"></div>
          </div>
        </div>

        <!-- Right On-Demand Inspector Drawer (Hidden by Default) -->
        <aside
          id="inspector-drawer"
          class="fixed top-4 right-4 bottom-4 w-[380px] max-w-[calc(100vw-2rem)] z-30 pointer-events-auto hud-surface-elevated rounded-xl flex flex-col translate-x-[calc(100%+2rem)] opacity-0 drawer-transition"
          aria-hidden="true"
        >
          <!-- Drawer Header -->
          <div class="p-4 border-b border-white/[0.08]">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span id="drawer-ext-dot" class="w-2 h-2 rounded-full shrink-0"></span>
                  <span id="drawer-ext-text" class="font-mono-code text-[11px] text-[#A1A1AA]"></span>
                  <span class="text-[#52525B]" aria-hidden="true">·</span>
                  <span id="drawer-depth" class="font-mono-code text-[11px] text-[#71717A] tabular-nums"></span>
                </div>
                <h2 id="drawer-filename" class="mt-1 text-base font-semibold text-[#F4F4F5] truncate"></h2>
                <p id="drawer-path" class="mt-0.5 font-mono-code text-xs text-[#A1A1AA] truncate"></p>
              </div>
              <button
                id="drawer-close-btn"
                type="button"
                aria-label="Close inspector"
                class="shrink-0 w-7 h-7 rounded-md flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors cursor-pointer text-base leading-none"
              >
                ×
              </button>
            </div>

            <!-- Unboxed Metadata Row -->
            <div class="mt-3 flex items-center gap-2 font-mono-code text-xs text-[#A1A1AA] tabular-nums">
              <span id="drawer-size"></span>
              <span class="text-[#52525B]" aria-hidden="true">·</span>
              <span id="drawer-lines"></span>
            </div>

            <!-- Drawer View Tabs -->
            <div class="mt-3.5 flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
              <button
                id="tab-connections-btn"
                type="button"
                class="flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Connections
              </button>
              <button
                id="tab-code-btn"
                type="button"
                class="flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Code Preview
              </button>
            </div>
          </div>

          <!-- Drawer Scrollable Body -->
          <div class="flex-1 min-h-0 overflow-y-auto observatory-scroll">
            <!-- Connections Tab -->
            <div id="drawer-connections-panel" class="p-4 space-y-5">
              <div>
                <div class="flex items-center justify-between mb-2">
                  <span class="text-xs font-medium text-[#F4F4F5] flex items-center gap-2">
                    <span class="w-2.5 h-[2px] bg-[#38BDF8] rounded-full"></span>
                    Outgoing Imports
                  </span>
                  <span id="outgoing-count" class="font-mono-code text-[11px] text-[#71717A] tabular-nums"></span>
                </div>
                <div id="outgoing-list" class="flex flex-col gap-1.5"></div>
              </div>

              <div class="border-t border-white/[0.08]"></div>

              <div>
                <div class="flex items-center justify-between mb-2">
                  <span class="text-xs font-medium text-[#F4F4F5] flex items-center gap-2">
                    <span class="w-2.5 h-[2px] bg-[#FBBF24] rounded-full"></span>
                    Incoming Dependents
                  </span>
                  <span id="incoming-count" class="font-mono-code text-[11px] text-[#71717A] tabular-nums"></span>
                </div>
                <div id="incoming-list" class="flex flex-col gap-1.5"></div>
              </div>
            </div>

            <!-- Code Preview Tab -->
            <div id="drawer-code-panel" class="hidden flex flex-col h-full">
              <div class="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06] bg-white/[0.02]">
                <span class="font-mono-code text-[11px] text-[#71717A]">Read-only preview</span>
                <button
                  id="copy-code-btn"
                  type="button"
                  class="font-mono-code text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5] px-2 py-1 rounded hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  Copy
                </button>
              </div>
              <div id="code-content" class="py-3 font-mono-code text-[12px] overflow-x-auto observatory-scroll"></div>
            </div>
          </div>
        </aside>
      </div>
    `;

    // Cache DOM refs
    this.landingOverlay = this.root.querySelector('#landing-overlay')!;
    this.urlInput = this.root.querySelector('#repo-url-input')!;
    this.folderInput = this.root.querySelector('#folder-input')!;
    this.folderPickBtn = this.root.querySelector('#folder-pick-btn')!;
    this.dropZonePill = this.root.querySelector('#drop-zone-pill')!;
    this.repoSubmitBtn = this.root.querySelector('#repo-submit-btn')!;
    this.ingestionStatusEl = this.root.querySelector('#ingestion-status')!;

    this.explorerChrome = this.root.querySelector('#explorer-chrome')!;
    this.breadcrumbRepoEl = this.root.querySelector('#breadcrumb-repo')!;
    this.breadcrumbBranchEl = this.root.querySelector('#breadcrumb-branch')!;

    this.labelsLayer = this.root.querySelector('#labels-layer')!;
    this.hoverTooltip = this.root.querySelector('#hover-tooltip')!;
    this.tooltipNameEl = this.root.querySelector('#tooltip-name')!;
    this.tooltipSizeEl = this.root.querySelector('#tooltip-size')!;

    this.legendPopover = this.root.querySelector('#legend-popover')!;
    this.controlsPopover = this.root.querySelector('#controls-popover')!;
    this.legendBtn = this.root.querySelector('#legend-toggle-btn')!;
    this.controlsBtn = this.root.querySelector('#controls-toggle-btn')!;
    this.nodeScaleSlider = this.root.querySelector('#node-scale-slider')!;
    this.nodeScaleValueEl = this.root.querySelector('#node-scale-value')!;
    this.edgeOpacitySlider = this.root.querySelector('#edge-opacity-slider')!;
    this.edgeOpacityValueEl = this.root.querySelector('#edge-opacity-value')!;

    this.searchBackdrop = this.root.querySelector('#search-backdrop')!;
    this.searchInput = this.root.querySelector('#search-input')!;
    this.searchResultsEl = this.root.querySelector('#search-results')!;
    this.searchCountEl = this.root.querySelector('#search-count')!;

    this.inspectorDrawer = this.root.querySelector('#inspector-drawer')!;
    this.drawerExtDot = this.root.querySelector('#drawer-ext-dot')!;
    this.drawerExtText = this.root.querySelector('#drawer-ext-text')!;
    this.drawerFilenameEl = this.root.querySelector('#drawer-filename')!;
    this.drawerPathEl = this.root.querySelector('#drawer-path')!;
    this.drawerSizeEl = this.root.querySelector('#drawer-size')!;
    this.drawerLinesEl = this.root.querySelector('#drawer-lines')!;
    this.drawerDepthEl = this.root.querySelector('#drawer-depth')!;
    this.tabConnectionsBtn = this.root.querySelector('#tab-connections-btn')!;
    this.tabCodeBtn = this.root.querySelector('#tab-code-btn')!;
    this.drawerConnectionsPanel = this.root.querySelector('#drawer-connections-panel')!;
    this.drawerCodePanel = this.root.querySelector('#drawer-code-panel')!;
    this.outgoingListEl = this.root.querySelector('#outgoing-list')!;
    this.incomingListEl = this.root.querySelector('#incoming-list')!;
    this.outgoingCountEl = this.root.querySelector('#outgoing-count')!;
    this.incomingCountEl = this.root.querySelector('#incoming-count')!;
    this.codeContentEl = this.root.querySelector('#code-content')!;
    this.copyCodeBtn = this.root.querySelector('#copy-code-btn')!;

    this.contextWarningEl = this.root.querySelector('#webgl-warning')!;
  }

  private bindEvents(): void {
    // State A: Sample repo chips
    this.root.querySelectorAll<HTMLButtonElement>('[data-sample-repo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const repoId = btn.dataset.sampleRepo;
        if (repoId) this.callbacks.onSelectSampleRepo(repoId);
      });
    });

    // State A: URL Submit via button or Enter
    const submitUrl = () => {
      if (this.state.isIngesting) return;
      const val = this.urlInput.value.trim();
      void this.callbacks.onSubmitGithubUrl(val);
    };

    this.repoSubmitBtn.addEventListener('click', submitUrl);
    this.urlInput.addEventListener('input', () => {
      if (this.state.ingestionError) {
        this.callbacks.onClearIngestionError?.();
      }
    });
    this.urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitUrl();
      }
    });

    // State A: Folder picker button + Drag/Drop support
    this.folderPickBtn.addEventListener('click', () => {
      if (this.state.isIngesting) return;
      this.callbacks.onClearIngestionError?.();
      this.folderInput.click();
    });

    this.folderInput.addEventListener('change', () => {
      const files = Array.from(this.folderInput.files || []);
      if (files.length === 0) return;
      void this.callbacks.onSelectLocalFolder(files);
      this.folderInput.value = '';
    });

    this.landingOverlay.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.dropZonePill.classList.add('border-white/35');
    });

    this.landingOverlay.addEventListener('dragleave', () => {
      this.dropZonePill.classList.remove('border-white/35');
    });

    this.landingOverlay.addEventListener('drop', (e) => {
      e.preventDefault();
      this.dropZonePill.classList.remove('border-white/35');
      if (this.state.isIngesting || !e.dataTransfer) return;
      this.callbacks.onClearIngestionError?.();
      void this.callbacks.onDropLocalItems(e.dataTransfer);
    });

    // State B: Top-left breadcrumb return to State A
    this.root.querySelector('#switch-repo-btn')?.addEventListener('click', () => {
      this.callbacks.onReturnToLanding();
    });

    // State B: Top-center search trigger
    this.root.querySelector('#open-search-btn')?.addEventListener('click', () => {
      this.callbacks.onToggleSearch(true);
    });

    // Bottom-left Pill buttons
    this.root.querySelector('#reset-view-btn')?.addEventListener('click', () => {
      this.callbacks.onResetView();
    });

    this.legendBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onTogglePopover(this.state.openPopover === 'legend' ? 'none' : 'legend');
    });

    this.controlsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onTogglePopover(this.state.openPopover === 'controls' ? 'none' : 'controls');
    });

    // Sliders
    this.nodeScaleSlider.addEventListener('input', () => {
      const val = parseFloat(this.nodeScaleSlider.value);
      this.nodeScaleValueEl.textContent = `${val.toFixed(2)}×`;
      this.callbacks.onChangeNodeScale(val);
    });

    this.edgeOpacitySlider.addEventListener('input', () => {
      const val = parseFloat(this.edgeOpacitySlider.value);
      this.edgeOpacityValueEl.textContent = `${Math.round(val * 100)}%`;
      this.callbacks.onChangeEdgeOpacity(val);
    });

    // Search Palette interactions
    this.searchBackdrop.addEventListener('click', (e) => {
      if (e.target === this.searchBackdrop) {
        this.callbacks.onToggleSearch(false);
      }
    });

    this.searchInput.addEventListener('input', () => {
      this.searchQuery = this.searchInput.value;
      this.searchActiveIdx = 0;
      this.renderSearchResults();
    });

    this.searchInput.addEventListener('keydown', (e) => {
      const matches = this.getFilteredFiles();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (matches.length > 0) {
          this.searchActiveIdx = (this.searchActiveIdx + 1) % matches.length;
          this.renderSearchResults();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (matches.length > 0) {
          this.searchActiveIdx = (this.searchActiveIdx - 1 + matches.length) % matches.length;
          this.renderSearchResults();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = matches[this.searchActiveIdx];
        if (chosen) {
          this.callbacks.onToggleSearch(false);
          this.callbacks.onSelectNode(chosen.id, true);
        }
      }
    });

    // Inspector Drawer Close + Tabs + Copy
    this.root.querySelector('#drawer-close-btn')?.addEventListener('click', () => {
      this.callbacks.onSelectNode(null, false);
    });

    this.tabConnectionsBtn.addEventListener('click', () => {
      this.activeDrawerTab = 'connections';
      this.syncDrawerTabs();
    });

    this.tabCodeBtn.addEventListener('click', () => {
      this.activeDrawerTab = 'code';
      this.syncDrawerTabs();
    });

    this.copyCodeBtn.addEventListener('click', async () => {
      const node = this.dataset.files.find((f) => f.id === this.state.selectedNodeId);
      if (!node) return;
      try {
        await navigator.clipboard.writeText(node.codePreview);
        this.copyCodeBtn.textContent = 'Copied';
        setTimeout(() => {
          this.copyCodeBtn.textContent = 'Copy';
        }, 1200);
      } catch {
        this.copyCodeBtn.textContent = 'Unavailable';
      }
    });

    // Close popovers when clicking outside
    document.addEventListener('click', (e) => {
      if (this.state.openPopover === 'none') return;
      const target = e.target as HTMLElement;
      if (
        !this.legendPopover.contains(target) &&
        !this.controlsPopover.contains(target) &&
        !this.legendBtn.contains(target) &&
        !this.controlsBtn.contains(target)
      ) {
        this.callbacks.onTogglePopover('none');
      }
    });
  }

  public syncState(nextState: AppState, dataset: RepoDataset): void {
    const prevSearchOpen = this.state.isSearchOpen;
    this.state = { ...nextState };
    this.dataset = dataset;

    // Mode visibility (State A vs State B)
    if (this.state.viewMode === 'landing') {
      this.landingOverlay.classList.remove('opacity-0', 'pointer-events-none');
      this.landingOverlay.classList.add('pointer-events-auto');
      this.explorerChrome.classList.add('opacity-0', 'pointer-events-none');
      this.labelsLayer.innerHTML = '';
      this.hideTooltip();
    } else {
      this.landingOverlay.classList.remove('pointer-events-auto');
      this.landingOverlay.classList.add('opacity-0', 'pointer-events-none');
      this.explorerChrome.classList.remove('opacity-0');
    }

    // Ingestion loading & error feedback in State A
    this.repoSubmitBtn.disabled = this.state.isIngesting;
    this.urlInput.disabled = this.state.isIngesting;
    this.folderPickBtn.disabled = this.state.isIngesting;
    this.repoSubmitBtn.textContent = this.state.isIngesting ? 'Loading…' : 'Explore';
    this.repoSubmitBtn.classList.toggle('opacity-60', this.state.isIngesting);
    this.repoSubmitBtn.classList.toggle('cursor-not-allowed', this.state.isIngesting);

    if (this.state.isIngesting) {
      this.ingestionStatusEl.textContent = this.state.ingestionProgress || 'Loading…';
      this.ingestionStatusEl.className = 'mt-3 text-xs font-mono-code max-w-md min-h-[1rem] text-[#A1A1AA]';
    } else if (this.state.ingestionError) {
      this.ingestionStatusEl.textContent = this.state.ingestionError;
      this.ingestionStatusEl.className = 'mt-3 text-xs font-mono-code max-w-md min-h-[1rem] text-rose-400/90';
    } else {
      this.ingestionStatusEl.textContent = '';
      this.ingestionStatusEl.className = 'hidden mt-3 text-xs font-mono-code max-w-md min-h-[1rem]';
    }

    // Breadcrumb
    this.breadcrumbRepoEl.textContent = this.state.breadcrumbRepoName;
    this.breadcrumbBranchEl.textContent = dataset.branch;

    // Popovers
    const showLegend = this.state.openPopover === 'legend';
    const showControls = this.state.openPopover === 'controls';
    this.legendPopover.classList.toggle('hidden', !showLegend);
    this.controlsPopover.classList.toggle('hidden', !showControls);
    this.legendBtn.classList.toggle('bg-white/[0.10]', showLegend);
    this.legendBtn.classList.toggle('text-[#F4F4F5]', showLegend);
    this.controlsBtn.classList.toggle('bg-white/[0.10]', showControls);
    this.controlsBtn.classList.toggle('text-[#F4F4F5]', showControls);

    // Command Palette
    this.searchBackdrop.classList.toggle('hidden', !this.state.isSearchOpen);
    if (this.state.isSearchOpen && !prevSearchOpen) {
      this.searchQuery = '';
      this.searchInput.value = '';
      this.searchActiveIdx = 0;
      this.renderSearchResults();
      requestAnimationFrame(() => this.searchInput.focus());
    }

    // Inspector Drawer
    if (!this.state.selectedNodeId) {
      this.activeDrawerTab = 'connections';
    }
    this.syncDrawer();
  }

  private syncDrawer(): void {
    const node = this.state.selectedNodeId
      ? this.dataset.files.find((f) => f.id === this.state.selectedNodeId) || null
      : null;

    if (!node || this.state.viewMode !== 'explorer') {
      this.inspectorDrawer.classList.add('translate-x-[calc(100%+2rem)]', 'opacity-0', 'pointer-events-none');
      this.inspectorDrawer.setAttribute('aria-hidden', 'true');
      return;
    }

    this.inspectorDrawer.classList.remove('translate-x-[calc(100%+2rem)]', 'opacity-0', 'pointer-events-none');
    this.inspectorDrawer.setAttribute('aria-hidden', 'false');

    this.drawerExtDot.style.backgroundColor = getExtensionColorCss(node.extension);
    this.drawerExtText.textContent = `.${node.extension}`;
    this.drawerDepthEl.textContent = `Ring ${node.depth}`;
    this.drawerFilenameEl.textContent = node.name;
    this.drawerPathEl.textContent = node.path;
    this.drawerSizeEl.textContent = formatBytes(node.sizeBytes);
    this.drawerLinesEl.textContent = `${node.lineCount} lines`;

    this.outgoingCountEl.textContent = String(node.outgoingIds.length);
    this.incomingCountEl.textContent = String(node.incomingIds.length);

    const fileMap = new Map(this.dataset.files.map((f) => [f.id, f]));

    const renderNeighborList = (container: HTMLElement, ids: string[], emptyLabel: string) => {
      if (ids.length === 0) {
        container.innerHTML = `<div class="text-xs text-[#71717A] py-1">${emptyLabel}</div>`;
        return;
      }
      container.innerHTML = ids
        .map((id) => {
          const target = fileMap.get(id);
          if (!target) return '';
          const dotColor = getExtensionColorCss(target.extension);
          return `<button
            type="button"
            data-jump-node="${escapeHtml(target.id)}"
            class="w-full text-left px-2.5 py-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] hover:border-white/[0.14] transition-colors flex items-center justify-between gap-2 cursor-pointer group"
          >
            <span class="min-w-0 flex items-center gap-2">
              <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${dotColor};"></span>
              <span class="font-mono-code text-xs text-[#F4F4F5] truncate">${escapeHtml(target.path)}</span>
            </span>
            <span class="font-mono-code text-[11px] text-[#71717A] group-hover:text-[#A1A1AA] shrink-0 tabular-nums">${formatBytes(target.sizeBytes)}</span>
          </button>`;
        })
        .join('');

      container.querySelectorAll<HTMLButtonElement>('[data-jump-node]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetId = btn.dataset.jumpNode;
          if (targetId) this.callbacks.onSelectNode(targetId, true);
        });
      });
    };

    renderNeighborList(this.outgoingListEl, node.outgoingIds, 'No internal imports');
    renderNeighborList(this.incomingListEl, node.incomingIds, 'No dependents found');

    const MAX_PREVIEW_LINES = 300;
    const rawLines = node.codePreview.split(/\r\n|\r|\n/);
    const isTruncated = rawLines.length > MAX_PREVIEW_LINES || node.lineCount > MAX_PREVIEW_LINES;
    const displayCode =
      rawLines.length > MAX_PREVIEW_LINES
        ? rawLines.slice(0, MAX_PREVIEW_LINES).join('\n')
        : node.codePreview;

    const highlightedHtml = renderHighlightedCode(displayCode, node.extension);
    this.codeContentEl.innerHTML = isTruncated
      ? `${highlightedHtml}<div class="mt-3 pt-2.5 border-t border-white/[0.06] text-[11px] font-mono-code text-[#71717A]">Truncated for performance — showing first 300 lines</div>`
      : highlightedHtml;
    this.syncDrawerTabs();
  }

  private syncDrawerTabs(): void {
    const isConn = this.activeDrawerTab === 'connections';
    this.drawerConnectionsPanel.classList.toggle('hidden', !isConn);
    this.drawerCodePanel.classList.toggle('hidden', isConn);

    this.tabConnectionsBtn.classList.toggle('bg-white/[0.10]', isConn);
    this.tabConnectionsBtn.classList.toggle('text-[#F4F4F5]', isConn);
    this.tabConnectionsBtn.classList.toggle('text-[#A1A1AA]', !isConn);

    this.tabCodeBtn.classList.toggle('bg-white/[0.10]', !isConn);
    this.tabCodeBtn.classList.toggle('text-[#F4F4F5]', !isConn);
    this.tabCodeBtn.classList.toggle('text-[#A1A1AA]', isConn);
  }

  private getFilteredFiles(): FileNode[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return this.dataset.files;
    return this.dataset.files.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.path.toLowerCase().includes(q) ||
        `.${f.extension}`.includes(q),
    );
  }

  private renderSearchResults(): void {
    const matches = this.getFilteredFiles();
    this.searchCountEl.textContent = `${matches.length} / ${this.dataset.files.length}`;

    if (matches.length === 0) {
      this.searchResultsEl.innerHTML = `<div class="py-8 text-center text-xs text-[#71717A]">No matching files in ${escapeHtml(this.state.breadcrumbRepoName)}</div>`;
      return;
    }

    if (this.searchActiveIdx >= matches.length) {
      this.searchActiveIdx = 0;
    }

    this.searchResultsEl.innerHTML = matches
      .map((file, idx) => {
        const isActive = idx === this.searchActiveIdx;
        const dotColor = getExtensionColorCss(file.extension);
        return `<button
          type="button"
          data-search-pick="${escapeHtml(file.id)}"
          class="w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 cursor-pointer transition-colors ${
            isActive ? 'bg-white/[0.10] text-[#F4F4F5]' : 'text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F5]'
          }"
        >
          <span class="min-w-0 flex items-center gap-2.5">
            <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${dotColor};"></span>
            <span class="font-mono-code text-xs text-[#F4F4F5] shrink-0">${escapeHtml(file.name)}</span>
            <span class="font-mono-code text-[11px] text-[#71717A] truncate">${escapeHtml(file.path)}</span>
          </span>
          <span class="font-mono-code text-[11px] text-[#71717A] shrink-0 tabular-nums">${formatBytes(file.sizeBytes)}</span>
        </button>`;
      })
      .join('');

    this.searchResultsEl.querySelectorAll<HTMLButtonElement>('[data-search-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.searchPick;
        if (id) {
          this.callbacks.onToggleSearch(false);
          this.callbacks.onSelectNode(id, true);
        }
      });
    });

    // Keep keyboard-selected row scrolled into view
    const activeEl = this.searchResultsEl.children[this.searchActiveIdx] as HTMLElement | undefined;
    activeEl?.scrollIntoView({ block: 'nearest' });
  }

  public updateTooltip(nodeId: string | null, clientX: number, clientY: number): void {
    if (!nodeId || this.state.viewMode !== 'explorer' || this.state.isSearchOpen) {
      this.hideTooltip();
      return;
    }

    const file = this.dataset.files.find((f) => f.id === nodeId);
    if (!file) {
      this.hideTooltip();
      return;
    }

    this.tooltipNameEl.textContent = file.name;
    this.tooltipSizeEl.textContent = formatBytes(file.sizeBytes);

    const pad = 14;
    const tipWidth = 220;
    const tipHeight = 36;
    const x = Math.min(clientX + pad, window.innerWidth - tipWidth);
    const y = Math.min(clientY + pad, window.innerHeight - tipHeight);

    this.hoverTooltip.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    this.hoverTooltip.classList.remove('opacity-0');
  }

  public hideTooltip(): void {
    this.hoverTooltip.classList.add('opacity-0');
  }

  public updateProjectedLabels(labels: ProjectedLabel[]): void {
    if (this.state.viewMode !== 'explorer' || labels.length === 0) {
      if (this.labelsLayer.childElementCount > 0) {
        this.labelsLayer.innerHTML = '';
      }
      return;
    }

    this.labelsLayer.innerHTML = labels
      .map((lbl) => {
        const isSelected = lbl.role === 'selected';
        const isGuide = lbl.role === 'guide';
        const borderClass = isSelected
          ? 'border-white/30 bg-[#12161F]/95 text-[#F4F4F5] shadow-lg'
          : isGuide
            ? 'border-white/25 bg-[#12161F]/90 text-[#F4F4F5]'
            : 'border-white/[0.10] bg-[#0F1219]/90 text-[#D4D4D8]';
        const roleCue =
          lbl.role === 'outgoing'
            ? `<span class="text-[#38BDF8]" aria-hidden="true">→</span>`
            : lbl.role === 'incoming'
              ? `<span class="text-[#FBBF24]" aria-hidden="true">←</span>`
              : isGuide
                ? `<span class="w-1.5 h-1.5 rounded-full bg-[#38BDF8]" aria-hidden="true"></span>`
                : '';

        return `<button
          type="button"
          data-label-jump="${escapeHtml(lbl.id)}"
          style="transform: translate3d(${lbl.x.toFixed(1)}px, ${lbl.y.toFixed(1)}px, 0) translate(-50%, -100%); z-index: ${lbl.zOrder};"
          class="absolute top-0 left-0 pointer-events-auto font-mono-code text-[11px] px-2 py-1 rounded-md border ${borderClass} flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:border-white/35 transition-colors"
        >
          ${roleCue}
          <span>${escapeHtml(lbl.name)}</span>
        </button>`;
      })
      .join('');

    this.labelsLayer.querySelectorAll<HTMLButtonElement>('[data-label-jump]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.labelJump;
        if (id) this.callbacks.onSelectNode(id, true);
      });
    });
  }

  public setContextWarning(visible: boolean): void {
    this.contextWarningEl.classList.toggle('hidden', !visible);
  }
}
