import { NormalizedFileRecord } from '../types.ts';
import { extractJsTsImports } from './jsImportExtractor.ts';
import { extractCppIncludes, extractPythonImports } from './pythonAndCppExtractors.ts';
import {
  resolveCppInclude,
  resolveJsTsImport,
  resolvePythonImport,
} from './pathResolver.ts';

export interface ParsedGraphNode {
  id: string;
  file: NormalizedFileRecord;
  outgoingIds: string[];
  incomingIds: string[];
}

export interface ParsedDependencyEdge {
  fromId: string;
  toId: string;
}

export interface ParsedDependencyGraph {
  nodes: ParsedGraphNode[];
  edges: ParsedDependencyEdge[];
}

const JS_TS_EXTS = new Set(['js', 'ts', 'jsx', 'tsx']);
const CPP_EXTS = new Set(['cpp', 'c', 'h', 'hpp']);

/**
 * Parses internal imports across JS/TS, Python, and C/C++ files and builds
 * a deduplicated directed dependency graph without self-loops.
 */
export function buildDependencyGraph(files: NormalizedFileRecord[]): ParsedDependencyGraph {
  const pathLookup = new Map<string, string>();
  const nodeMap = new Map<string, ParsedGraphNode>();
  const outgoingSets = new Map<string, Set<string>>();
  const incomingSets = new Map<string, Set<string>>();

  for (const file of files) {
    const id = file.path;
    pathLookup.set(file.path, id);
    nodeMap.set(id, {
      id,
      file,
      outgoingIds: [],
      incomingIds: [],
    });
    outgoingSets.set(id, new Set<string>());
    incomingSets.set(id, new Set<string>());
  }

  const edges: ParsedDependencyEdge[] = [];

  for (const file of files) {
    const fromId = file.path;
    const ext = file.extension.toLowerCase();

    let specifiers: string[] = [];
    let resolver: (fromPath: string, spec: string, lookup: Map<string, string>) => string | null;

    if (JS_TS_EXTS.has(ext)) {
      specifiers = extractJsTsImports(file.content);
      resolver = resolveJsTsImport;
    } else if (ext === 'py') {
      specifiers = extractPythonImports(file.content);
      resolver = resolvePythonImport;
    } else if (CPP_EXTS.has(ext)) {
      specifiers = extractCppIncludes(file.content);
      resolver = resolveCppInclude;
    } else {
      continue;
    }

    const fromOutgoing = outgoingSets.get(fromId)!;

    for (const specifier of specifiers) {
      const targetId = resolver(file.path, specifier, pathLookup);
      if (!targetId || targetId === fromId) continue;
      if (fromOutgoing.has(targetId)) continue;

      fromOutgoing.add(targetId);
      incomingSets.get(targetId)!.add(fromId);
      edges.push({ fromId, toId: targetId });
    }
  }

  const nodes: ParsedGraphNode[] = [];
  for (const [id, node] of nodeMap.entries()) {
    node.outgoingIds = Array.from(outgoingSets.get(id)!);
    node.incomingIds = Array.from(incomingSets.get(id)!);
    nodes.push(node);
  }

  return { nodes, edges };
}
