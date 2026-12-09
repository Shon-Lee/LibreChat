import { AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';
import {
  THRESHOLD_ORIGIN_LABEL,
  THRESHOLD_VERDICT_LABEL,
  thresholdOrigin,
  thresholdVerdict,
} from './evidence';
import { useAopGraph } from './GraphProvider';

const TONE = { ok: 'good', breach: 'bad', unsure: 'warn' } as const;

/**
 * A threshold's status cell: An toàn or Cảnh báo only when its inputs are given numbers, otherwise
 * "Chưa đủ số để kết luận"; and whose limit it is, the owner's or the industry suggestion.
 */
export default function ThresholdState({ id, passes }: { id: string; passes: boolean }) {
  const { intakeV2 } = useAopGraph();
  const verdict = thresholdVerdict(passes, intakeV2.facts);
  const Icon = verdict === 'ok' ? CheckCircle2 : verdict === 'breach' ? AlertTriangle : HelpCircle;
  return (
    <span className="aop-thr-state" data-verdict={verdict}>
      <span className="aop-badge" data-tone={TONE[verdict]}>
        <Icon size={11} aria-hidden="true" />
        {THRESHOLD_VERDICT_LABEL[verdict]}
      </span>
      <small className="aop-thr-origin">
        {THRESHOLD_ORIGIN_LABEL[thresholdOrigin(intakeV2, id)]}
      </small>
    </span>
  );
}
