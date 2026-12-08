import type { VizBlockAction, VizVisualBlock } from './types';
import OptionStressTableCard from './OptionStressTableCard';
import DivergingRankingCard from './DivergingRankingCard';
import BeforeAfterPatchCard from './BeforeAfterPatchCard';
import WaterfallBridgeCard from './WaterfallBridgeCard';
import ActionScriptCard from './ActionScriptCard';
import CausalTreeCard from './CausalTreeCard';

/**
 * Renders one AI-selected block natively. Unknown future block types render nothing, so an
 * older client never breaks on a newer skill's output.
 */
export default function VisualBlockRenderer({
  block,
  onAction,
}: {
  block: VizVisualBlock;
  onAction?: (action: VizBlockAction) => void;
}) {
  switch (block.type) {
    case 'waterfall_bridge':
      return <WaterfallBridgeCard block={block} />;
    case 'diverging_ranking':
      return <DivergingRankingCard block={block} />;
    case 'option_stress_table':
      return <OptionStressTableCard block={block} />;
    case 'causal_tree':
      return (
        <CausalTreeCard
          block={block}
          onOpenFlow={
            onAction
              ? (flowSlug, stepOrder) => onAction({ type: 'open_flow', flowSlug, stepOrder })
              : undefined
          }
        />
      );
    case 'before_after_patch':
      return (
        <BeforeAfterPatchCard
          block={block}
          onApply={
            onAction
              ? (patchId, flowSlug) => onAction({ type: 'apply_patch', patchId, flowSlug })
              : undefined
          }
        />
      );
    case 'action_script_card':
      return (
        <ActionScriptCard
          block={block}
          onCopy={onAction ? (text) => onAction({ type: 'copy_script', text }) : undefined}
        />
      );
    default:
      return null;
  }
}

/** 1–3 blocks stacked inside a chat turn, artifact or workspace view. */
export function VisualBlockList({
  blocks,
  onAction,
}: {
  blocks?: VizVisualBlock[];
  onAction?: (action: VizBlockAction) => void;
}) {
  if (!blocks || blocks.length === 0) {
    return null;
  }
  return (
    <div className="cos-viz-stack">
      {blocks.map((block, i) => (
        <VisualBlockRenderer key={`${block.type}-${i}`} block={block} onAction={onAction} />
      ))}
    </div>
  );
}
