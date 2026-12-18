export interface DepthInputNode {
  id: string;
  name: string;
  outgoingIds: string[];
  incomingIds: string[];
}

const ENTRYPOINT_STEMS = new Set(['main', 'index', 'app', 'server']);
const MAX_LAYOUT_DEPTH = 6;

function isCommonEntrypointName(fileName: string): boolean {
  const dotIdx = fileName.lastIndexOf('.');
  const stem = (dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName).toLowerCase();
  return ENTRYPOINT_STEMS.has(stem);
}

/**
 * Assigns a finite hierarchical depth (0..MAX_LAYOUT_DEPTH) to every node
 * using cycle-safe BFS from detected entrypoints.
 */
export function assignHierarchicalDepths(nodes: DepthInputNode[]): Map<string, number> {
  const depths = new Map<string, number>();
  if (nodes.length === 0) return depths;

  const nodeById = new Map<string, DepthInputNode>();
  for (const node of nodes) {
    nodeById.set(node.id, node);
  }

  // 1. Identify depth = 0 seeds:
  //    Prefer 0-incoming nodes (especially common entrypoint filenames or roots with outgoing edges).
  let seeds = nodes.filter(
    (n) =>
      n.incomingIds.length === 0 &&
      (isCommonEntrypointName(n.name) || n.outgoingIds.length > 0),
  );

  // Fallback to any 0-incoming nodes, or entrypoint-named nodes if all are in cycles
  if (seeds.length === 0) {
    seeds = nodes.filter((n) => n.incomingIds.length === 0);
  }
  if (seeds.length === 0) {
    seeds = nodes.filter((n) => isCommonEntrypointName(n.name));
  }

  // If every node is part of a cycle and no entrypoint name matches, seed from highest outgoing degree
  if (seeds.length === 0) {
    let best = nodes[0];
    for (const node of nodes) {
      if (node.outgoingIds.length > best.outgoingIds.length) {
        best = node;
      }
    }
    seeds = [best];
  }

  // 2. Cycle-safe BFS along outgoingIds
  const visited = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = [];

  for (const seed of seeds) {
    if (!visited.has(seed.id)) {
      visited.add(seed.id);
      depths.set(seed.id, 0);
      queue.push({ id: seed.id, depth: 0 });
    }
  }

  let head = 0;
  let maxAssignedDepth = 0;
  const maxSteps = nodes.length * 4 + 16;

  while (head < queue.length && head < maxSteps) {
    const current = queue[head++];
    const node = nodeById.get(current.id);
    if (!node) continue;

    for (const targetId of node.outgoingIds) {
      if (visited.has(targetId) || !nodeById.has(targetId)) continue;
      visited.add(targetId);
      const nextDepth = Math.min(current.depth + 1, MAX_LAYOUT_DEPTH);
      depths.set(targetId, nextDepth);
      if (nextDepth > maxAssignedDepth) {
        maxAssignedDepth = nextDepth;
      }
      queue.push({ id: targetId, depth: nextDepth });
    }
  }

  // 3. Assign any disconnected / unreachable components to a sensible outer tier
  const outerTier = Math.min(Math.max(1, maxAssignedDepth + 1), MAX_LAYOUT_DEPTH);
  for (const node of nodes) {
    if (!depths.has(node.id)) {
      depths.set(node.id, outerTier);
    }
  }

  return depths;
}
