import { AppState, PopoverKind, RepoDataset } from '../types.ts';
import { SAMPLE_REPOS } from '../data/datasets.ts';

export type StoreListener = (state: AppState, dataset: RepoDataset) => void;

export class AppStore {
  private state: AppState;
  private dataset: RepoDataset;
  private listeners = new Set<StoreListener>();

  constructor(initialRepoId = 'kanapath') {
    const initialDataset = SAMPLE_REPOS[initialRepoId] || SAMPLE_REPOS['kanapath'];
    this.dataset = initialDataset;
    this.state = {
      viewMode: 'landing',
      activeRepoId: initialDataset.id,
      breadcrumbRepoName: initialDataset.label,
      selectedNodeId: null,
      hoveredNodeId: null,
      isSearchOpen: false,
      openPopover: 'none',
      nodeScale: 1.0,
      edgeOpacity: 0.24,
      isIngesting: false,
      ingestionProgress: null,
      ingestionError: null,
    };
  }

  public getState(): AppState {
    return this.state;
  }

  public getDataset(): RepoDataset {
    return this.dataset;
  }

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.state, this.dataset);
    }
  }

  public setHoveredNode(nodeId: string | null): void {
    this.state.hoveredNodeId = nodeId;
  }

  public setSelectedNode(nodeId: string | null): void {
    this.state.selectedNodeId = nodeId;
    this.state.openPopover = 'none';
    this.notify();
  }

  public enterExplorer(dataset: RepoDataset): void {
    this.dataset = dataset;
    this.state.activeRepoId = dataset.id;
    this.state.breadcrumbRepoName = dataset.label;
    this.state.viewMode = 'explorer';
    this.state.selectedNodeId = null;
    this.state.hoveredNodeId = null;
    this.state.isSearchOpen = false;
    this.state.openPopover = 'none';
    this.state.isIngesting = false;
    this.state.ingestionProgress = null;
    this.state.ingestionError = null;
    this.notify();
  }

  public returnToLanding(): void {
    this.state.viewMode = 'landing';
    this.state.selectedNodeId = null;
    this.state.hoveredNodeId = null;
    this.state.isSearchOpen = false;
    this.state.openPopover = 'none';
    this.state.isIngesting = false;
    this.state.ingestionProgress = null;
    this.state.ingestionError = null;
    this.notify();
  }

  public resetView(): void {
    this.state.openPopover = 'none';
    this.state.selectedNodeId = null;
    this.notify();
  }

  public setSearchOpen(open: boolean): void {
    if (this.state.viewMode !== 'explorer') return;
    this.state.isSearchOpen = open;
    if (open) this.state.openPopover = 'none';
    this.notify();
  }

  public setPopover(kind: PopoverKind): void {
    this.state.openPopover = kind;
    this.notify();
  }

  public setNodeScale(scale: number): void {
    this.state.nodeScale = scale;
  }

  public setEdgeOpacity(opacity: number): void {
    this.state.edgeOpacity = opacity;
  }

  public setIngestionStatus(
    isIngesting: boolean,
    error: string | null = null,
    progress: string | null = null,
  ): void {
    this.state.isIngesting = isIngesting;
    this.state.ingestionError = error;
    this.state.ingestionProgress = progress;
    this.notify();
  }
}
