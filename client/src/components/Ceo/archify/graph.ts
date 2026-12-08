import type { ArchifyEdge } from './engine';

export type ReachDirection = 'upstream' | 'downstream';

export interface GraphMatch {
  nodes: Set<string>;
  /** Edge ids (`from->to`) on the match. */
  edges: Set<string>;
}

export function edgeKey(from: string, to: string) {
  return `${from}->${to}`;
}

export function neighbors(edges: ArchifyEdge[], id: string) {
  return {
    incoming: edges.filter((e) => e.to === id).map((e) => e.from),
    outgoing: edges.filter((e) => e.from === id).map((e) => e.to),
  };
}

/** The node, its direct neighbors and the edges between them. */
export function focusMatch(edges: ArchifyEdge[], id: string): GraphMatch {
  const nodes = new Set([id]);
  const keys = new Set<string>();
  for (const e of edges) {
    if (e.from === id || e.to === id) {
      nodes.add(e.from);
      nodes.add(e.to);
      keys.add(edgeKey(e.from, e.to));
    }
  }
  return { nodes, edges: keys };
}

/** Everything that feeds into (upstream) or follows from (downstream) a node. */
export function reachMatch(
  edges: ArchifyEdge[],
  id: string,
  direction: ReachDirection,
): GraphMatch {
  const nodes = new Set([id]);
  const keys = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const current = queue.shift() as string;
    for (const e of edges) {
      const forward = direction === 'downstream' && e.from === current;
      const backward = direction === 'upstream' && e.to === current;
      if (!forward && !backward) {
        continue;
      }
      keys.add(edgeKey(e.from, e.to));
      const next = forward ? e.to : e.from;
      if (!nodes.has(next)) {
        nodes.add(next);
        queue.push(next);
      }
    }
  }
  return { nodes, edges: keys };
}

/** Shortest directed path from `from` to `to`; falls back to an undirected path. */
export function routeMatch(edges: ArchifyEdge[], from: string, to: string): GraphMatch | null {
  const search = (directed: boolean) => {
    const prev = new Map<string, { node: string; key: string }>();
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const current = queue.shift() as string;
      if (current === to) {
        break;
      }
      for (const e of edges) {
        const steps: Array<[string, string]> = [];
        if (e.from === current) {
          steps.push([e.to, edgeKey(e.from, e.to)]);
        }
        if (!directed && e.to === current) {
          steps.push([e.from, edgeKey(e.from, e.to)]);
        }
        for (const [next, key] of steps) {
          if (!seen.has(next)) {
            seen.add(next);
            prev.set(next, { node: current, key });
            queue.push(next);
          }
        }
      }
    }
    if (!seen.has(to)) {
      return null;
    }
    const nodes = new Set([to]);
    const keys = new Set<string>();
    let cursor = to;
    while (cursor !== from) {
      const step = prev.get(cursor);
      if (!step) {
        break;
      }
      keys.add(step.key);
      nodes.add(step.node);
      cursor = step.node;
    }
    return { nodes, edges: keys };
  };
  if (from === to) {
    return { nodes: new Set([from]), edges: new Set() };
  }
  return search(true) ?? search(false);
}
