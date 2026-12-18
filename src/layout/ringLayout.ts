import { RingTierSpec } from '../types.ts';
import { assignHierarchicalDepths } from './depthAssignment.ts';
import { computeLogNodeRadius } from './nodeScaling.ts';

export interface LayoutInputNode {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
  outgoingIds: string[];
  incomingIds: string[];
}

export interface NodeLayoutResult {
  x: number;
  y: number;
  z: number;
  radius: number;
  depth: number;
}

export interface DynamicLayoutOutput {
  nodes: Map<string, NodeLayoutResult>;
  rings: RingTierSpec[];
}

const MIN_ARC_SPACING = 3.4;
const MIN_RING_GAP = 7.5;
const TIER_Y_STEP = 6.6;

function getParentFolder(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Computes hierarchical depths, logarithmic node radii, dynamic non-overlapping
 * ring radii, and folder-clustered 3D coordinates for 10 to 300+ files.
 */
export function computeDynamicConstellationLayout(
  inputNodes: LayoutInputNode[],
): DynamicLayoutOutput {
  const nodes = new Map<string, NodeLayoutResult>();
  const rings: RingTierSpec[] = [];

  if (inputNodes.length === 0) {
    return { nodes, rings };
  }

  const depths = assignHierarchicalDepths(inputNodes);

  // Group nodes by assigned depth tier
  const buckets = new Map<number, LayoutInputNode[]>();
  for (const node of inputNodes) {
    const depth = depths.get(node.id) ?? 0;
    const list = buckets.get(depth) ?? [];
    list.push(node);
    buckets.set(depth, list);
  }

  const sortedDepths = Array.from(buckets.keys()).sort((a, b) => a - b);
  const totalTiers = sortedDepths.length;
  const topY = ((totalTiers - 1) * TIER_Y_STEP) / 2;

  let prevRadius = 0;

  sortedDepths.forEach((depth, tierIdx) => {
    const tierNodes = buckets.get(depth)!;

    // Sort nodes within each ring by parent folder path, then full path
    tierNodes.sort((a, b) => {
      const folderA = getParentFolder(a.path);
      const folderB = getParentFolder(b.path);
      if (folderA !== folderB) return folderA.localeCompare(folderB);
      return a.path.localeCompare(b.path);
    });

    const count = tierNodes.length;
    const minCircumferenceRadius = (count * MIN_ARC_SPACING) / (2 * Math.PI);

    let ringRadius: number;
    if (tierIdx === 0) {
      ringRadius = count === 1 ? 0 : Math.max(4.8, minCircumferenceRadius);
    } else {
      ringRadius = Math.max(prevRadius + MIN_RING_GAP, minCircumferenceRadius);
    }
    prevRadius = ringRadius;

    const ringY = topY - tierIdx * TIER_Y_STEP;
    rings.push({ depth, radius: ringRadius, y: ringY });

    // Distribute nodes around the ring with gentle folder-based clustering offsets
    const baseStep = (Math.PI * 2) / Math.max(count, 1);
    const tierPhase = tierIdx * 0.65;

    tierNodes.forEach((node, idx) => {
      const folder = getParentFolder(node.path);
      const folderHash = hashString(folder || '__root__');
      const nodeHash = hashString(node.path);

      // Gentle angular jitter bounded within +/-18% of slot width to preserve non-overlap
      const angularJitter = (nodeHash - 0.5) * baseStep * 0.36;
      const angle = idx * baseStep + tierPhase + angularJitter;

      // Subtle radial & vertical offset per folder so related files cluster organically
      const radialJitter = ringRadius === 0 ? 0 : (folderHash - 0.5) * 1.8 + (nodeHash - 0.5) * 0.9;
      const r = Math.max(0, ringRadius + radialJitter);
      const yOffset = (folderHash - 0.5) * 2.2 + Math.sin(angle * 2 + idx) * 0.55;

      nodes.set(node.id, {
        x: Math.cos(angle) * r,
        y: ringY + yOffset,
        z: Math.sin(angle) * r,
        radius: computeLogNodeRadius(node.sizeBytes),
        depth,
      });
    });
  });

  return { nodes, rings };
}
