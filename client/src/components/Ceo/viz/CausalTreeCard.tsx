import { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { VizCausalTreeBlock } from './types';
import { compileCausalTree } from '../archify/compileCeoEaGraphs';
import ArchifyEmbed from '../archify/ArchifyEmbed';
import { VizHeader } from './primitives';

export default function CausalTreeCard({
  block,
  onOpenFlow,
}: {
  block: VizCausalTreeBlock;
  onOpenFlow?: (flowSlug: string, stepOrder?: number) => void;
}) {
  const compiled = useMemo(() => compileCausalTree(block), [block]);
  return (
    <section className="cos-viz cos-viz-card cos-viz-tree">
      <VizHeader title={block.title} />
      {compiled.ok && <ArchifyEmbed svg={compiled.svg} testId="viz-tree-svg" />}
      <div className="cos-viz-tree-body" data-compact={compiled.ok || undefined}>
        <div className="cos-viz-tree-root">
          <strong>{block.root.label}</strong>
          {block.root.value && <b className="num">{block.root.value}</b>}
        </div>
        <ul className="cos-viz-tree-branches">
          {block.branches.map((branch, i) => (
            <li key={`${branch.label}-${i}`}>
              <div className="cos-viz-tree-node">
                <span>{branch.label}</span>
                {branch.value && <b className="num">{branch.value}</b>}
              </div>
              {branch.children && branch.children.length > 0 && (
                <ul className="cos-viz-tree-leaves">
                  {branch.children.map((leaf, j) => (
                    <li key={`${leaf.label}-${j}`}>
                      <div
                        className="cos-viz-tree-node"
                        data-leaf="true"
                        data-linked={leaf.flowSlug ? 'true' : undefined}
                      >
                        <span>{leaf.label}</span>
                        {leaf.value && <b className="num">{leaf.value}</b>}
                        {leaf.flowSlug && onOpenFlow && (
                          <button
                            type="button"
                            className="cos-viz-linkbtn"
                            onClick={() => onOpenFlow(leaf.flowSlug as string, leaf.stepOrder)}
                          >
                            {leaf.stepOrder != null
                              ? `Mở luồng · bước ${leaf.stepOrder}`
                              : 'Mở luồng'}
                            <ArrowUpRight size={12} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
