import { IngestedRepository, NormalizedFileRecord } from '../types.ts';
import {
  MAX_INGESTED_FILES,
  isIgnoredPath,
  isSupportedSourceFile,
  normalizeFileRecord,
  normalizeRelativePath,
} from './filterAndNormalize.ts';

interface CollectedLocalFile {
  relativePath: string;
  file: File;
}

function readFileFromEntry(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

function readAllDirectoryEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const entries: FileSystemEntry[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(entries);
          } else {
            entries.push(...batch);
            readBatch();
          }
        },
        (err) => reject(err),
      );
    };
    readBatch();
  });
}

async function traverseEntry(
  entry: FileSystemEntry,
  parentPath: string,
  collected: CollectedLocalFile[],
): Promise<void> {
  if (collected.length >= MAX_INGESTED_FILES) return;

  const currentPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;

  if (entry.isDirectory) {
    // Skip ignored directories immediately without traversing their subtrees
    if (isIgnoredPath(`${currentPath}/`)) return;
    const dirEntry = entry as FileSystemDirectoryEntry;
    const entries = await readAllDirectoryEntries(dirEntry.createReader());
    for (const child of entries) {
      if (collected.length >= MAX_INGESTED_FILES) break;
      await traverseEntry(child, currentPath, collected);
    }
    return;
  }

  if (entry.isFile) {
    if (!isSupportedSourceFile(currentPath)) return;
    const file = await readFileFromEntry(entry as FileSystemFileEntry);
    collected.push({ relativePath: currentPath, file });
  }
}

function stripRootPrefix(paths: CollectedLocalFile[]): {
  label: string;
  items: CollectedLocalFile[];
} {
  if (paths.length === 0) {
    return { label: 'local-folder', items: [] };
  }

  const firstSegments = paths[0].relativePath.split('/').filter(Boolean);
  const candidateRoot = firstSegments.length > 1 ? firstSegments[0] : '';
  const allShareRoot =
    candidateRoot.length > 0 &&
    paths.every((item) => item.relativePath.startsWith(`${candidateRoot}/`));

  if (!allShareRoot) {
    const fallbackLabel =
      paths.length === 1
        ? paths[0].relativePath.replace(/\.[^.]+$/, '')
        : 'local-workspace';
    return { label: fallbackLabel, items: paths };
  }

  return {
    label: candidateRoot,
    items: paths.map((item) => ({
      relativePath: item.relativePath.slice(candidateRoot.length + 1),
      file: item.file,
    })),
  };
}

async function readCollectedFiles(
  label: string,
  items: CollectedLocalFile[],
  onProgress?: (message: string) => void,
): Promise<IngestedRepository> {
  if (items.length === 0) {
    throw new Error(
      'No supported source files found (.js, .ts, .jsx, .tsx, .py, .cpp, .c, .h, .hpp, .css, .html).',
    );
  }

  let completed = 0;
  const total = items.length;
  onProgress?.(`Reading 0 / ${total} files...`);

  const records: NormalizedFileRecord[] = await Promise.all(
    items.map(async ({ relativePath, file }) => {
      const content = await file.text();
      completed += 1;
      if (completed === total || completed % 10 === 0) {
        onProgress?.(`Reading ${completed} / ${total} files...`);
      }
      return normalizeFileRecord(relativePath, content, file.size);
    }),
  );

  return {
    label,
    branch: 'local',
    source: 'local',
    files: records,
  };
}

/**
 * Ingests files selected via `<input type="file" webkitdirectory />`.
 */
export async function ingestLocalFileList(
  files: File[],
  onProgress?: (message: string) => void,
): Promise<IngestedRepository> {
  onProgress?.('Scanning folder...');
  const candidates: CollectedLocalFile[] = [];

  for (const file of files) {
    if (candidates.length >= MAX_INGESTED_FILES) break;
    const rawPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const relativePath = normalizeRelativePath(rawPath);
    if (!isSupportedSourceFile(relativePath)) continue;
    candidates.push({ relativePath, file });
  }

  const { label, items } = stripRootPrefix(candidates);
  return readCollectedFiles(label, items, onProgress);
}

/**
 * Ingests dropped folders/files via `DataTransferItem.webkitGetAsEntry()`,
 * falling back to `dataTransfer.files` if directory entries are unavailable.
 */
export async function ingestLocalDataTransfer(
  dataTransfer: DataTransfer,
  onProgress?: (message: string) => void,
): Promise<IngestedRepository> {
  onProgress?.('Scanning folder...');
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) =>
      typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null,
    )
    .filter((entry): entry is FileSystemEntry => entry !== null);

  if (entries.length === 0) {
    return ingestLocalFileList(Array.from(dataTransfer.files || []), onProgress);
  }

  const collected: CollectedLocalFile[] = [];
  for (const entry of entries) {
    if (collected.length >= MAX_INGESTED_FILES) break;
    await traverseEntry(entry, '', collected);
  }

  const { label, items: normalizedItems } = stripRootPrefix(collected);
  return readCollectedFiles(label, normalizedItems, onProgress);
}
