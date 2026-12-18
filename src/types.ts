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

export interface FileNode {
  id: string;
  name: string;
  path: string;
  extension: FileExtension;
  languageGroup: LanguageGroup;
  sizeBytes: number;
  lineCount: number;
  /** 0 = Core Entrypoints, 1 = Primary Subsystems, 2 = Modules & Services, 3 = Leaf Utilities & Native Primitives */
  depth: 0 | 1 | 2 | 3;
  outgoingIds: string[];
  incomingIds: string[];
  codePreview: string;
  position: { x: number; y: number; z: number };
}

export interface RepoDataset {
  id: string;
  label: string;
  branch: string;
  files: FileNode[];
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
  ingestionError: string | null;
}
