import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, Copy, ShieldAlert } from 'lucide-react';
import type { CeoAdvisorInsight } from 'librechat-data-provider';
import type { VizBlockAction, VizVisualBlock } from '../viz';
import { VisualBlockList } from '../viz';
import { PLAN_PATHS } from '../paths';
import { useLocalize } from '~/hooks';

function branchNodeState(idx: number, currentBranch: number): 'done' | 'active' | 'pending' {
  const stepNum = idx + 1;
  if (currentBranch === 5 || stepNum < currentBranch) {
    return 'done';
  }
  if (stepNum === currentBranch) {
    return 'active';
  }
  return 'pending';
}

/** Typed Frappe blocks inside a chat turn; their actions jump to the flow view or copy a script. */
function InsightBlocks({
  blocks,
  onCopy,
}: {
  blocks: VizVisualBlock[];
  onCopy: (text: string) => void;
}) {
  const navigate = useNavigate();
  const onAction = (action: VizBlockAction) => {
    if (action.type === 'copy_script') {
      onCopy(action.text);
      return;
    }
    if (action.flowSlug) {
      navigate(`${PLAN_PATHS.flows}?flow=${encodeURIComponent(action.flowSlug)}`);
    }
  };
  return <VisualBlockList blocks={blocks} onAction={onAction} />;
}

export default function InsightCard({
  insight,
  onApplyPrompt,
}: {
  insight: CeoAdvisorInsight;
  onApplyPrompt?: (text: string) => void;
}) {
  const localize = useLocalize();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const handleCopy = async (body: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(body);
      setCopyError(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };

  const isGrillInProgress = Boolean(insight.grill && insight.grill.branch <= 4);

  if (isGrillInProgress && insight.grill) {
    return (
      <section
        className="cos-insight cos-insight-compact"
        data-kind="grill"
        aria-label={insight.badge}
      >
        <div className="cos-grill-compact-top">
          <span className="cos-insight-badge">{insight.badge}</span>
          <ol className="cos-grill-track">
            {insight.grill.branchLabels.map((label, idx) => {
              const state = branchNodeState(idx, insight.grill!.branch);
              return (
                <li key={label} data-state={state}>
                  <span className="cos-grill-dot" aria-hidden="true">
                    {state === 'done' ? <Check size={11} /> : idx + 1}
                  </span>
                  <span className="cos-grill-lbl">{label.replace(/^\d+\.\s*/, '')}</span>
                </li>
              );
            })}
          </ol>
        </div>
        {insight.gateAlert && insight.gateAlert.level === 'red' && (
          <div className="cos-insight-gate" data-level="red" role="note">
            <ShieldAlert size={15} aria-hidden="true" />
            <div>
              <strong>{insight.gateAlert.title}</strong>
              <p>{insight.gateAlert.detail}</p>
            </div>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="cos-insight" data-kind={insight.kind} aria-label={insight.badge}>
      <header className="cos-insight-head">
        <span className="cos-insight-badge">{insight.badge}</span>
        <strong className="cos-insight-title">{insight.headline}</strong>
      </header>

      {insight.gateAlert && (
        <div className="cos-insight-gate" data-level={insight.gateAlert.level} role="note">
          {insight.gateAlert.level === 'red' ? (
            <ShieldAlert size={16} aria-hidden="true" />
          ) : (
            <AlertTriangle size={16} aria-hidden="true" />
          )}
          <div>
            <strong>{insight.gateAlert.title}</strong>
            <p>{insight.gateAlert.detail}</p>
          </div>
        </div>
      )}

      {insight.grill && (
        <div className="cos-grill-box">
          <ol className="cos-grill-stepper">
            {insight.grill.branchLabels.map((label, idx) => {
              const state = branchNodeState(idx, insight.grill!.branch);
              return (
                <li key={label} data-state={state}>
                  <span className="cos-grill-dot" aria-hidden="true">
                    {state === 'done' ? <Check size={12} /> : idx + 1}
                  </span>
                  <span className="cos-grill-lbl">{label.replace(/^\d+\.\s*/, '')}</span>
                </li>
              );
            })}
          </ol>

          {insight.grill.answers.length > 0 && (
            <div className="cos-grill-answers">
              <span className="cos-grill-sub">{localize('com_cos_insight_locked_answers')}</span>
              <ul>
                {insight.grill.answers.map((ans, i) => (
                  <li key={`${i}-${ans.slice(0, 16)}`}>{ans}</li>
                ))}
              </ul>
            </div>
          )}

          {insight.grill.ifThenRules && insight.grill.ifThenRules.length > 0 && (
            <div className="cos-grill-ifthen">
              <span className="cos-grill-sub">{localize('com_cos_insight_ifthen_title')}</span>
              <ul>
                {insight.grill.ifThenRules.map((rule) => (
                  <li key={rule.slice(0, 24)}>{rule}</li>
                ))}
              </ul>
            </div>
          )}

          {insight.grill.applyPrompt && onApplyPrompt && (
            <div className="cos-grill-cta">
              <button
                type="button"
                className="cos-btn cos-btn-pri cos-btn-sm"
                onClick={() => onApplyPrompt(insight.grill!.applyPrompt!)}
              >
                <span>{localize('com_cos_insight_apply_plan')}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {insight.lenses && insight.lenses.length > 0 && (
        <div className="cos-debate-wrap">
          <div className="cos-debate-grid">
            {insight.lenses.map((lens) => (
              <article key={lens.role} className="cos-debate-lens" data-role={lens.role}>
                <strong>{lens.title}</strong>
                <p>{lens.verdict}</p>
              </article>
            ))}
          </div>
          {insight.bottleneckVerdict && (
            <div className="cos-debate-verdict">
              <span>{localize('com_cos_insight_bottleneck')}</span>
              <strong>{insight.bottleneckVerdict}</strong>
            </div>
          )}
        </div>
      )}

      {insight.metrics && insight.metrics.length > 0 && (
        <div className="cos-insight-metrics">
          {insight.metrics.map((metric) => (
            <div
              key={metric.label}
              className="cos-insight-metric"
              data-tone={metric.tone ?? 'neutral'}
            >
              <span className="cos-insight-m-lbl">{metric.label}</span>
              <strong className="cos-insight-m-val num">{metric.value}</strong>
              {metric.sub && <small className="cos-insight-m-sub">{metric.sub}</small>}
            </div>
          ))}
        </div>
      )}

      {insight.steps && insight.steps.length > 0 && (
        <ol className="cos-insight-ladder">
          {insight.steps.map((row) => (
            <li
              key={`${row.step}-${row.value}`}
              data-highlight={row.highlight ? 'true' : undefined}
            >
              <div className="cos-ladder-left">
                <span className="cos-ladder-step">{row.step}</span>
                <strong className="cos-ladder-val num">{row.value}</strong>
              </div>
              <p className="cos-ladder-detail">{row.detail}</p>
            </li>
          ))}
        </ol>
      )}

      {insight.visualBlocks && insight.visualBlocks.length > 0 && (
        <InsightBlocks blocks={insight.visualBlocks} onCopy={(text) => void handleCopy(text)} />
      )}

      {insight.copyScript && (
        <div className="cos-insight-script">
          <div className="cos-insight-script-head">
            <strong>{insight.copyScript.title}</strong>
            <button
              type="button"
              className="cos-btn cos-btn-sm"
              onClick={() => void handleCopy(insight.copyScript!.body)}
            >
              {copied ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <Copy size={14} aria-hidden="true" />
              )}
              <span>{localize(copied ? 'com_cos_mcp_copied' : 'com_cos_insight_copy_script')}</span>
            </button>
          </div>
          {copyError && (
            <p className="cos-banner cos-banner-error cos-m0" role="alert">
              {localize('com_cos_zalo_script_copy_failed')}
            </p>
          )}
          <pre className="cos-insight-script-body">{insight.copyScript.body}</pre>
        </div>
      )}
    </section>
  );
}
