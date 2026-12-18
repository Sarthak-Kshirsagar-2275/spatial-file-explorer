export type FileExtension = 'js' | 'ts' | 'py' | 'cpp' | 'h';

export type LanguageGroup = 'js_ts' | 'py' | 'cpp_h';

/**
 * Normalized file record contract returned by all ingestion adapters
 * (local folder picker, drag-and-drop, and GitHub API).
 */
export interface NormalizedFileRecord {
  path: string;
  name: string;
  extension: string;
  sizeBytes: number;
  lineCount: number;
  content: string;
}

export type IngestionSource = 'local' | 'github';

export interface IngestedRepository {
  label: string;
  branch: string;
  source: IngestionSource;
  files: NormalizedFileRecord[];
}

export interface RingTierSpec {
  depth: number;
  radius: number;
  y: number;
}

export interface FileNode {
  id: string;
  name: string;
  path: string;
  extension: FileExtension;
  languageGroup: LanguageGroup;
  sizeBytes: number;
  lineCount: number;
  /** Hierarchical dependency depth: 0 = Core Entrypoints, 1+ = Expanding Subsystems & Modules */
  depth: number;
  outgoingIds: string[];
  incomingIds: string[];
  codePreview: string;
  radius?: number;
  position: { x: number; y: number; z: number };
}

export interface RepoDataset {
  id: string;
  label: string;
  branch: string;
  files: FileNode[];
  rings?: RingTierSpec[];
}

export type ViewMode = 'landing' | 'explorer';

export type PopoverKind = 'none' | 'legend' | 'controls';

export interface AppState {
  viewMode: ViewMode;
  activeRepoId: string;
  breadcrumbRepoName: string;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  isSearchOpen: boolean;
  openPopover: PopoverKind;
  nodeScale: number;
  edgeOpacity: number;
  isIngesting: boolean;
  ingestionProgress: string | null;
  ingestionError: string | null;
}
