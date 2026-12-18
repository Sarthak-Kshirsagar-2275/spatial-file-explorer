import './index.css';
import { IngestedRepository, PopoverKind, RepoDataset } from './types.ts';
import {
  SAMPLE_REPOS,
  buildDatasetFromIngestedRepo,
} from './data/datasets.ts';
import { ConstellationScene } from './engine/constellationScene.ts';
import { ingestGithubRepository } from './ingestion/githubRepoAdapter.ts';
import { ingestLocalDataTransfer, ingestLocalFileList } from './ingestion/localFolderAdapter.ts';
import { buildDependencyGraph } from './parser/graphBuilder.ts';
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

  const store = new AppStore('kanapath');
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

  function handleIngestedRepository(ingested: IngestedRepository): void {
    store.setIngestionStatus(true, null, 'Resolving imports...');
    const graph = buildDependencyGraph(ingested.files);

    console.info('[Spatial File Explorer] Ingested repository:', {
      source: ingested.source,
      name: ingested.label,
      branch: ingested.branch,
      totalFiles: ingested.files.length,
      sampleEntry: ingested.files[0] ?? null,
    });

    console.info('[Spatial File Explorer] Parsed dependency graph:', {
      totalNodes: graph.nodes.length,
      totalEdges: graph.edges.length,
      sampleLinks: graph.edges.slice(0, 10).map((e) => `${e.fromId} -> ${e.toId}`),
      graph,
    });

    const dataset = buildDatasetFromIngestedRepo(ingested, graph);
    enterExplorerWithDataset(dataset);
  }

  async function runIngestion(
    task: (onProgress: (message: string) => void) => Promise<IngestedRepository>,
  ): Promise<void> {
    if (store.getState().isIngesting) return;
    store.setIngestionStatus(true, null, 'Starting...');
    try {
      const ingested = await task((message) => {
        store.setIngestionStatus(true, null, message);
      });
      handleIngestedRepository(ingested);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to ingest repository. Please try again.';
      console.error('[Spatial File Explorer] Ingestion failed:', err);
      store.setIngestionStatus(false, message, null);
    }
  }

  hud = new ExplorerHud(hudHost, store.getDataset(), store.getState(), {
    onSelectSampleRepo: (repoId) => {
      if (store.getState().isIngesting) return;
      store.setIngestionStatus(false, null, null);
      const ds = SAMPLE_REPOS[repoId] || SAMPLE_REPOS['kanapath'];
      enterExplorerWithDataset(ds);
    },
    onSubmitGithubUrl: (rawInput) =>
      runIngestion((onProgress) => ingestGithubRepository(rawInput, onProgress)),
    onSelectLocalFolder: (files) =>
      runIngestion((onProgress) => ingestLocalFileList(files, onProgress)),
    onDropLocalItems: (dataTransfer) =>
      runIngestion((onProgress) => ingestLocalDataTransfer(dataTransfer, onProgress)),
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
