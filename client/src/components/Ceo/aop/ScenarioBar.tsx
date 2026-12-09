import { Upload, ShieldCheck, AlertTriangle, Layers, Table2 } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import type { ScenarioId } from './companyBridge';
import { ARCHETYPE_LABELS } from './companyBridge';
import { useAopGraph, useNode } from './GraphProvider';

const SCENARIO_OPTIONS: Array<{ id: ScenarioId; label: string }> = [
  { id: 'conservative', label: 'Thận trọng' },
  { id: 'base', label: 'Chuẩn' },
  { id: 'stretch', label: 'Bứt phá' },
  { id: 'custom', label: 'Của tôi' },
];

export default function ScenarioBar({ hideLensToggle = false }: { hideLensToggle?: boolean } = {}) {
  const {
    company,
    scenarioId,
    setScenarioId,
    lens,
    setLens,
    batches,
    setIntakeOpen,
  } = useAopGraph();

  const violations = useNode('thr.violations');
  const overrideCount = company.memory.overrides.length;
  const hasImported = !company.isDemo || batches.length > 0;
  const archetypeTitle = ARCHETYPE_LABELS[company.archetype].title;

  return (
    <section className="aop-bar" aria-label="Thanh kịch bản và góc nhìn điều hành">
      <div className="aop-bar-group">
        <span className="aop-badge" data-tone="brand">
          {archetypeTitle}
        </span>
        {hasImported ? (
          <span className="aop-badge" data-tone="good">
            Đã nạp ({batches.length > 0 ? batches[0].sourceName : 'Hồ sơ doanh nghiệp'})
          </span>
        ) : (
          <span className="aop-badge" data-tone="warn">
            Dữ liệu mẫu
          </span>
        )}
        {overrideCount > 0 && (
          <span className="aop-badge" data-tone="ceo">
            Số của anh/chị ({overrideCount})
          </span>
        )}
        <span className="aop-badge">Số liệu đến {aop.fmtDateVN(company.asOf)}</span>
        {violations.value === 0 ? (
          <span className="aop-badge" data-tone="good">
            <ShieldCheck size={13} aria-hidden="true" />
            {company.thresholds.length}/{company.thresholds.length} ngưỡng an toàn
          </span>
        ) : (
          <span className="aop-badge" data-tone="bad">
            <AlertTriangle size={13} aria-hidden="true" />
            {violations.value} ngưỡng cảnh báo
          </span>
        )}
      </div>

      <div className="aop-bar-group">
        <div className="aop-seg" role="group" aria-label="Chọn kịch bản giả định">
          {SCENARIO_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="aop-seg-btn"
              data-active={scenarioId === opt.id ? 'true' : undefined}
              aria-pressed={scenarioId === opt.id}
              onClick={() => setScenarioId(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {!hideLensToggle && (
          <div className="aop-seg" role="group" aria-label="Chọn góc nhìn">
            <button
              type="button"
              className="aop-seg-btn"
              data-active={lens === 'decision' ? 'true' : undefined}
              aria-pressed={lens === 'decision'}
              onClick={() => setLens('decision')}
            >
              <Layers size={13} aria-hidden="true" style={{ marginRight: 4, verticalAlign: -2 }} />
              Tổng quan
            </button>
            <button
              type="button"
              className="aop-seg-btn"
              data-active={lens === 'sheet' ? 'true' : undefined}
              aria-pressed={lens === 'sheet'}
              onClick={() => setLens('sheet')}
            >
              <Table2 size={13} aria-hidden="true" style={{ marginRight: 4, verticalAlign: -2 }} />
              Số liệu chi tiết
            </button>
          </div>
        )}

        <button
          type="button"
          className="aop-btn"
          data-variant="primary"
          onClick={() => setIntakeOpen(true)}
        >
          <Upload size={13} aria-hidden="true" />
          <span>Nạp dữ liệu (5 phút)</span>
        </button>
      </div>
    </section>
  );
}
