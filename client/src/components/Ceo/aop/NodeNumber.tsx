import { Lock } from 'lucide-react';
import { useAopGraph, useNode } from './GraphProvider';

export default function NodeNumber({
  nodeId,
  signed = false,
  className = '',
  text,
}: {
  nodeId: string;
  signed?: boolean;
  className?: string;
  /** Shown instead of the node's own formatting, so a table can print rounded figures that add up. */
  text?: string;
}) {
  const { inspectNode } = useAopGraph();
  const reading = useNode(nodeId, { signed });

  return (
    <button
      type="button"
      className={`aop-num-link ${className}`.trim()}
      data-node-id={nodeId}
      data-locked={reading.isLocked ? 'true' : undefined}
      title={`${reading.label} - bấm để xem cách tính và nguồn số liệu`}
      onClick={(event) => {
        event.stopPropagation();
        inspectNode(nodeId);
      }}
    >
      <span>{text ?? reading.formatted}</span>
      {reading.isLocked && <Lock size={11} aria-label="Số của anh/chị" />}
    </button>
  );
}
