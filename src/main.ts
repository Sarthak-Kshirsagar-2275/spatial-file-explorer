import './index.css';
import { AppState, PopoverKind, RepoDataset } from './types.ts';
import {
  SAMPLE_REPOS,
  buildCustomRepoDataset,
  extractRepoNameFromInput,
} from './data/datasets.ts';
import { ConstellationScene } from './engine/constellationScene.ts';
import { ExplorerHud } from './ui/hud.ts';

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  // Dedicated isolated mount container for WebGL canvas + HUD overlay container
  const canvasHost = document.createElement('div');
  canvasHost.className = 'fixed inset-0 w-screen h-screen';
  const hudHost = document.createElement('div');
  hudHost.className = 'fixed inset-0 w-screen h-screen pointer-events-none';
  appRoot.appendChild(canvasHost);
  appRoot.appendChild(hudHost);

  let currentDataset: RepoDataset = SAMPLE_REPOS['three.js'];

  const state: AppState = {
    viewMode: 'landing',
    activeRepoId: 'three.js',
    breadcrumbRepoName: 'three.js',
    selectedNodeId: null,
    hoveredNodeId: null,
    isSearchOpen: false,
    openPopover: 'none',
    nodeScale: 1.0,
    edgeOpacity: 0.24,
  };

  let hud: ExplorerHud;

  const sceneEngine = new ConstellationScene(canvasHost, {
    onHoverNode: (nodeId, clientX, clientY) => {
      state.hoveredNodeId = nodeId;
      hud.updateTooltip(nodeId, clientX, clientY);
    },
    onSelectNode: (nodeId) => {
      selectNode(nodeId, Boolean(nodeId));
    },
    onProjectedLabels: (labels) => {
      hud.updateProjectedLabels(labels);
    },
    onContextStatusChange: (lost) => {
      hud.setContextWarning(lost);
    },
  });

  function selectNode(nodeId: string | null, shouldFly = true): void {
    state.selectedNodeId = nodeId;
    state.openPopover = 'none';
    sceneEngine.setSelectedNode(nodeId, shouldFly);
    hud.syncState(state, currentDataset);
  }

  function enterExplorerWithDataset(dataset: RepoDataset): void {
    currentDataset = dataset;
    state.activeRepoId = dataset.id;
    state.breadcrumbRepoName = dataset.label;
    state.viewMode = 'explorer';
    state.selectedNodeId = null;
    state.hoveredNodeId = null;
    state.isSearchOpen = false;
    state.openPopover = 'none';

    sceneEngine.loadDataset(currentDataset);
    sceneEngine.setViewMode('explorer');
    hud.syncState(state, currentDataset);
  }

  hud = new ExplorerHud(hudHost, currentDataset, state, {
    onSelectSampleRepo: (repoId) => {
      const ds = SAMPLE_REPOS[repoId] || SAMPLE_REPOS['three.js'];
      enterExplorerWithDataset(ds);
    },
    onSubmitCustomRepo: (rawInput, droppedPaths) => {
      const repoName = extractRepoNameFromInput(rawInput);
      const customDataset = buildCustomRepoDataset(repoName, droppedPaths);
      enterExplorerWithDataset(customDataset);
    },
    onReturnToLanding: () => {
      state.viewMode = 'landing';
      state.selectedNodeId = null;
      state.hoveredNodeId = null;
      state.isSearchOpen = false;
      state.openPopover = 'none';
      sceneEngine.setViewMode('landing');
      hud.syncState(state, currentDataset);
    },
    onSelectNode: (nodeId, shouldFly = true) => {
      selectNode(nodeId, shouldFly);
    },
    onResetView: () => {
      state.openPopover = 'none';
      if (state.selectedNodeId) {
        state.selectedNodeId = null;
        sceneEngine.setSelectedNode(null, false);
      }
      sceneEngine.resetView();
      hud.syncState(state, currentDataset);
    },
    onToggleSearch: (open) => {
      if (state.viewMode !== 'explorer') return;
      state.isSearchOpen = open;
      if (open) state.openPopover = 'none';
      hud.syncState(state, currentDataset);
    },
    onTogglePopover: (kind: PopoverKind) => {
      state.openPopover = kind;
      hud.syncState(state, currentDataset);
    },
    onChangeNodeScale: (scale) => {
      state.nodeScale = scale;
      sceneEngine.setNodeScale(scale);
    },
    onChangeEdgeOpacity: (opacity) => {
      state.edgeOpacity = opacity;
      sceneEngine.setEdgeOpacity(opacity);
    },
  });

  // Load default drifting constellation in State A
  sceneEngine.loadDataset(currentDataset);
  sceneEngine.setViewMode('landing');

  // Global keyboard shortcuts (Cmd/Ctrl+K, R, and Stacked Escape Priority)
  window.addEventListener('keydown', (e) => {
    const activeTag = (document.activeElement?.tagName || '').toLowerCase();
    const isTypingInInput = activeTag === 'input' || activeTag === 'textarea';

    // Cmd+K / Ctrl+K toggles Command Palette in Explorer Mode
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      if (state.viewMode !== 'explorer') return;
      e.preventDefault();
      state.isSearchOpen = !state.isSearchOpen;
      if (state.isSearchOpen) state.openPopover = 'none';
      hud.syncState(state, currentDataset);
      return;
    }

    // Stacked Escape Priority:
    // 1. Close Command Palette or Legend/Controls popover
    // 2. Close Inspector Drawer & clear active node selection
    // 3. No-op at base Explorer view
    if (e.key === 'Escape') {
      if (state.viewMode !== 'explorer') return;

      if (state.isSearchOpen) {
        e.preventDefault();
        state.isSearchOpen = false;
        hud.syncState(state, currentDataset);
        return;
      }

      if (state.openPopover !== 'none') {
        e.preventDefault();
        state.openPopover = 'none';
        hud.syncState(state, currentDataset);
        return;
      }

      if (state.selectedNodeId !== null) {
        e.preventDefault();
        selectNode(null, false);
        return;
      }
      return;
    }

    // 'R' resets camera view when not typing in an input
    if (!isTypingInInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'r') {
      if (state.viewMode !== 'explorer' || state.isSearchOpen) return;
      e.preventDefault();
      state.openPopover = 'none';
      if (state.selectedNodeId) {
        state.selectedNodeId = null;
        sceneEngine.setSelectedNode(null, false);
      }
      sceneEngine.resetView();
      hud.syncState(state, currentDataset);
    }
  });

  window.addEventListener('beforeunload', () => {
    sceneEngine.dispose();
  });
}

bootstrap();
