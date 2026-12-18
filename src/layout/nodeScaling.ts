export const MIN_NODE_RADIUS = 0.45;
export const MAX_NODE_RADIUS = 1.25;

/**
 * Computes a bounded visual node radius from byte size using `Math.log(sizeBytes + 1)`
 * so large files remain proportional and tiny files stay easy to click.
 */
export function computeLogNodeRadius(sizeBytes: number): number {
  const safeBytes = Math.max(0, sizeBytes);
  // Map ~100 B (log ~4.6) .. ~100 KB (log ~11.5) into [0.45, 1.25]
  const raw = 0.1 + Math.log(safeBytes + 1) * 0.1;
  return Math.min(MAX_NODE_RADIUS, Math.max(MIN_NODE_RADIUS, raw));
}
