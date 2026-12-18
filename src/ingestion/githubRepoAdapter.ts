import { IngestedRepository, NormalizedFileRecord } from '../types.ts';
import {
  MAX_INGESTED_FILES,
  isSupportedSourceFile,
  normalizeFileRecord,
} from './filterAndNormalize.ts';

export interface ParsedGithubRepo {
  owner: string;
  repo: string;
}

interface GitTreeEntry {
  path: string;
  type: 'blob' | 'tree' | string;
  size?: number;
}

interface GitTreeResponse {
  tree?: GitTreeEntry[];
  truncated?: boolean;
}

const FETCH_CONCURRENCY = 10;

/**
 * Parses `owner` and `repo` from standard GitHub URLs or `owner/repo` shorthand.
 * Accepts with/without `https://`, `www.`, trailing slashes, `.git`, or `/tree/...`.
 */
export function parseGithubRepoUrl(rawInput: string): ParsedGithubRepo {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please enter a GitHub repository URL (e.g. github.com/mrdoob/three.js).');
  }

  let pathPart = trimmed;

  if (/^https?:\/\//i.test(trimmed) || trimmed.toLowerCase().includes('github.com')) {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(withProtocol);
    } catch {
      throw new Error('Invalid GitHub URL. Expected format: https://github.com/owner/repo');
    }

    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      throw new Error('Only github.com repository URLs are supported.');
    }

    pathPart = parsed.pathname;
  }

  const segments = pathPart
    .replace(/^\/+|\/+$/g, '')
    .split('/')
    .filter(Boolean);

  if (segments.length < 2) {
    throw new Error('Invalid GitHub repository URL. Expected format: github.com/owner/repo');
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');

  if (!owner || !repo || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) {
    throw new Error('Invalid GitHub owner or repository name.');
  }

  return { owner, repo };
}

async function fetchTreeForBranch(
  owner: string,
  repo: string,
  branch: string,
): Promise<{ status: number; data: GitTreeResponse | null }> {
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo,
  )}/git/trees/${encodeURIComponent(branch)}?recursive=1`;

  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (!response.ok) {
    return { status: response.status, data: null };
  }

  const data = (await response.json()) as GitTreeResponse;
  return { status: response.status, data };
}

async function fetchRawFileContent(
  owner: string,
  repo: string,
  branch: string,
  filePath: string,
): Promise<string> {
  const encodedPath = filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo,
  )}/${encodeURIComponent(branch)}/${encodedPath}`;

  const response = await fetch(rawUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch raw file "${filePath}" (HTTP ${response.status}).`);
  }
  return response.text();
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex++;
      results[current] = await worker(items[current]);
    }
  }

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/**
 * Fetches a public GitHub repository's file tree (trying `main`, then `master`)
 * and downloads raw source file contents via `raw.githubusercontent.com`.
 */
export async function ingestGithubRepository(
  rawInput: string,
  onProgress?: (message: string) => void,
): Promise<IngestedRepository> {
  const { owner, repo } = parseGithubRepoUrl(rawInput);

  onProgress?.('Fetching tree...');
  let resolvedBranch = 'main';
  let treeAttempt = await fetchTreeForBranch(owner, repo, 'main');

  if (treeAttempt.status === 404) {
    resolvedBranch = 'master';
    treeAttempt = await fetchTreeForBranch(owner, repo, 'master');
  }

  if (treeAttempt.status === 403 || treeAttempt.status === 429) {
    throw new Error(
      'GitHub API rate limit exceeded (60 requests/hour unauthenticated). Please wait and try again, or drop a local folder.',
    );
  }

  if (treeAttempt.status === 404) {
    throw new Error(
      `Repository "${owner}/${repo}" was not found or is private (checked branches: main, master).`,
    );
  }

  if (!treeAttempt.data || !Array.isArray(treeAttempt.data.tree)) {
    throw new Error(
      `Unable to load repository tree for "${owner}/${repo}" (HTTP ${treeAttempt.status}).`,
    );
  }

  const sourceEntries = treeAttempt.data.tree
    .filter((entry) => entry.type === 'blob' && isSupportedSourceFile(entry.path))
    .slice(0, MAX_INGESTED_FILES);

  if (sourceEntries.length === 0) {
    throw new Error(
      `No supported source files found in "${owner}/${repo}" (.js, .ts, .jsx, .tsx, .py, .cpp, .c, .h, .hpp, .css, .html).`,
    );
  }

  let completed = 0;
  const total = sourceEntries.length;
  onProgress?.(`Reading 0 / ${total} files...`);

  const files: NormalizedFileRecord[] = await mapWithConcurrency(
    sourceEntries,
    FETCH_CONCURRENCY,
    async (entry) => {
      const content = await fetchRawFileContent(owner, repo, resolvedBranch, entry.path);
      completed += 1;
      if (completed === total || completed % 5 === 0) {
        onProgress?.(`Reading ${completed} / ${total} files...`);
      }
      return normalizeFileRecord(entry.path, content, entry.size);
    },
  );

  return {
    label: repo,
    branch: resolvedBranch,
    source: 'github',
    files,
  };
}
