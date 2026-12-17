/**
 * Progress roll-up for the goal tree (vision → goals → projects → tasks).
 * Pure: it receives already-computed habit adherence and metric progress and
 * returns progress for every node, so the UI and the widget show the same
 * numbers.
 */

export type NodeStatus = "active" | "done" | "resolved" | "paused" | "dropped";

export interface RollupNode {
  id: string;
  parentId: string | null;
  status: NodeStatus;
  /** Relative weight among siblings. Default 1; 0 means "doesn't count". */
  weight?: number;
  /** Manual progress 0–1 that wins over everything computed. */
  override?: number | null;
}

export interface RollupLink {
  nodeId: string;
  /** Progress of the linked habit or metric, 0–1, or null when there's no data yet. */
  progress: number | null;
  weight?: number;
}

export interface RollupResult {
  /** null when a node has nothing that counts (e.g. paused or dropped). */
  progress: Map<string, number | null>;
}

const EXCLUDED: ReadonlySet<NodeStatus> = new Set(["paused", "dropped"]);

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/**
 * Rules, in order:
 * 1. A manual override wins.
 * 2. done / resolved = 100 %.
 * 3. paused / dropped are left out of their parent's average (progress null).
 * 4. Otherwise: weighted average of active children and linked habits/metrics.
 *    Links with no data yet are left out rather than counted as 0.
 * 5. An active leaf with nothing linked = 0 %.
 */
export function rollup(nodes: readonly RollupNode[], links: readonly RollupLink[] = []): RollupResult {
  const children = new Map<string, RollupNode[]>();
  const byId = new Map<string, RollupNode>();
  for (const node of nodes) {
    byId.set(node.id, node);
    if (node.parentId !== null) {
      const list = children.get(node.parentId) ?? [];
      list.push(node);
      children.set(node.parentId, list);
    }
  }
  const linksByNode = new Map<string, RollupLink[]>();
  for (const link of links) {
    const list = linksByNode.get(link.nodeId) ?? [];
    list.push(link);
    linksByNode.set(link.nodeId, list);
  }

  const progress = new Map<string, number | null>();
  const visiting = new Set<string>();

  const compute = (node: RollupNode): number | null => {
    if (progress.has(node.id)) return progress.get(node.id)!;
    if (visiting.has(node.id)) throw new Error(`Cycle in goal tree at ${node.id}`);
    visiting.add(node.id);

    let result: number | null;
    if (node.override !== undefined && node.override !== null) {
      result = clamp01(node.override);
    } else if (node.status === "done" || node.status === "resolved") {
      result = 1;
    } else if (EXCLUDED.has(node.status)) {
      result = null;
    } else {
      let sum = 0;
      let totalWeight = 0;
      for (const child of children.get(node.id) ?? []) {
        const value = compute(child);
        const weight = child.weight ?? 1;
        if (value === null || weight <= 0) continue;
        sum += value * weight;
        totalWeight += weight;
      }
      for (const link of linksByNode.get(node.id) ?? []) {
        const weight = link.weight ?? 1;
        if (link.progress === null || weight <= 0) continue;
        sum += clamp01(link.progress) * weight;
        totalWeight += weight;
      }
      // An active node with nothing that counts yet (no parts, or only parts without data) is at 0 %.
      result = totalWeight > 0 ? sum / totalWeight : 0;
    }

    visiting.delete(node.id);
    progress.set(node.id, result);
    return result;
  };

  for (const node of nodes) {
    if (node.parentId !== null && !byId.has(node.parentId)) {
      throw new Error(`Node ${node.id} points at missing parent ${node.parentId}`);
    }
    compute(node);
  }
  return { progress };
}

/** Progress of a paused/dropped node's own subtree, ignoring its status, for showing it on its own page. */
export function subtreeProgress(
  nodeId: string,
  nodes: readonly RollupNode[],
  links: readonly RollupLink[] = [],
): number | null {
  const patched = nodes.map((n) =>
    n.id === nodeId && EXCLUDED.has(n.status) ? { ...n, status: "active" as const } : n,
  );
  return rollup(patched, links).progress.get(nodeId) ?? null;
}
