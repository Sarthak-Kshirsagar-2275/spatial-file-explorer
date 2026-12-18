import './index.css';
import { PopoverKind, RepoDataset } from './types.ts';
import {
  SAMPLE_REPOS,
  buildCustomRepoDataset,
  extractRepoNameFromInput,
} from './data/datasets.ts';
import { ConstellationScene } from './engine/constellationScene.ts';
import { AppStore } from './state/store.ts';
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

  const store = new AppStore('three.js');
  let hud: ExplorerHud;

  const sceneEngine = new ConstellationScene(canvasHost, {
    onHoverNode: (nodeId, clientX, clientY) => {
      store.setHoveredNode(nodeId);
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
    store.setSelectedNode(nodeId);
    sceneEngine.setSelectedNode(nodeId, shouldFly);
  }

  function enterExplorerWithDataset(dataset: RepoDataset): void {
    sceneEngine.loadDataset(dataset);
    sceneEngine.setViewMode('explorer');
    store.enterExplorer(dataset);
  }

  hud = new ExplorerHud(hudHost, store.getDataset(), store.getState(), {
    onSelectSampleRepo: (repoId) => {
      const ds = SAMPLE_REPOS[repoId] || SAMPLE_REPOS['three.js'];
      enterExplorerWithDataset(ds);
    },
    onSubmitGithubUrl: (rawInput) => {
      const repoName = extractRepoNameFromInput(rawInput || 'custom-repo');
      enterExplorerWithDataset(buildCustomRepoDataset(repoName));
    },
    onSelectLocalFolder: (files) => {
      const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || files[0].name;
      const rootFolder = firstRel.split('/')[0] || 'local-folder';
      const paths = files.map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
      enterExplorerWithDataset(buildCustomRepoDataset(rootFolder, paths));
    },
    onDropLocalItems: (dataTransfer) => {
      const files = Array.from(dataTransfer.files || []);
      if (files.length === 0) return;
      const names = files.map((f) => f.name);
      const label = names.length === 1 ? names[0].replace(/\.[^.]+$/, '') : 'dropped-workspace';
      enterExplorerWithDataset(buildCustomRepoDataset(label, names));
    },
    onClearIngestionError: () => {
      if (store.getState().ingestionError) {
        store.setIngestionStatus(false, null);
      }
    },
    onReturnToLanding: () => {
      sceneEngine.setViewMode('landing');
      store.returnToLanding();
    },
    onSelectNode: (nodeId, shouldFly = true) => {
      selectNode(nodeId, shouldFly);
    },
    onResetView: () => {
      if (store.getState().selectedNodeId) {
        sceneEngine.setSelectedNode(null, false);
      }
      sceneEngine.resetView();
      store.resetView();
    },
    onToggleSearch: (open) => {
      store.setSearchOpen(open);
    },
    onTogglePopover: (kind: PopoverKind) => {
      store.setPopover(kind);
    },
    onChangeNodeScale: (scale) => {
      store.setNodeScale(scale);
      sceneEngine.setNodeScale(scale);
    },
    onChangeEdgeOpacity: (opacity) => {
      store.setEdgeOpacity(opacity);
      sceneEngine.setEdgeOpacity(opacity);
    },
  });

  store.subscribe((nextState, nextDataset) => {
    hud.syncState(nextState, nextDataset);
  });

  // Load default drifting constellation in State A
  sceneEngine.loadDataset(store.getDataset());
  sceneEngine.setViewMode('landing');

  // Global keyboard shortcuts (Cmd/Ctrl+K, R, and Stacked Escape Priority)
  window.addEventListener('keydown', (e) => {
    const state = store.getState();
    const activeTag = (document.activeElement?.tagName || '').toLowerCase();
    const isTypingInInput = activeTag === 'input' || activeTag === 'textarea';

    // Cmd+K / Ctrl+K toggles Command Palette in Explorer Mode
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      if (state.viewMode !== 'explorer') return;
      e.preventDefault();
      store.setSearchOpen(!state.isSearchOpen);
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
        store.setSearchOpen(false);
        return;
      }

      if (state.openPopover !== 'none') {
        e.preventDefault();
        store.setPopover('none');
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
      if (state.selectedNodeId) {
        sceneEngine.setSelectedNode(null, false);
      }
      sceneEngine.resetView();
      store.resetView();
    }
  });

  window.addEventListener('beforeunload', () => {
    sceneEngine.dispose();
  });
}

bootstrap();
