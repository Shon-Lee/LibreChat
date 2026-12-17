import { aop } from 'librechat-data-provider';
import { FileCheck2, ArrowRight, MessageSquare } from 'lucide-react';
import type { AopSheetIndex, UnifiedPlanSpace } from './GraphProvider';
import { guessedMoneyFacts, joinFactNames, FACT_PLAIN_NAME } from './evidence';
import { formatNodeValue, useAopGraph } from './GraphProvider';
import { thresholdWords } from './companyBridge';
import ThresholdState from './ThresholdState';
import NodeNumber from './NodeNumber';
import { useCeo } from '../context';
import SheetView from './SheetView';

function stepForRange(unit: string, min: number, max: number): number {
  if (
    unit === 'day' ||
    unit === 'ngày' ||
    unit === 'tháng' ||
    unit === 'month' ||
    unit === 'count'
  ) {
    return 1;
  }
  if (unit === 'ratio' || unit === '%') {
    return 0.005;
  }
  if (unit === 'dong') {
    return Math.max(1_000_000, Math.round((max - min) / 100));
  }
  return (max - min) / 100 || 0.01;
}

function AssumptionLever({ nodeId }: { nodeId: string }) {
  const { company, result, updateAssumption, inspectNode } = useAopGraph();
  const assumption = company.assumptions.find((a) => a.id === nodeId);
  if (!assumption || !result.has(nodeId)) {
    return null;
  }
  const current = result.get(nodeId);
  const step = stepForRange(assumption.unit, assumption.min, assumption.max);

  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 9,
        border: '1px solid var(--aop-border)',
        background: 'var(--aop-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        <button
          type="button"
          className="aop-num-link"
          style={{ fontWeight: 600, fontSize: 'var(--t-xs)' }}
          onClick={() => inspectNode(nodeId)}
        >
          {assumption.label}
        </button>
        <strong style={{ fontSize: 'var(--t-xs)' }}>
          {formatNodeValue(current, assumption.unit)}
        </strong>
      </div>
      <input
        type="range"
        min={assumption.min}
        max={assumption.max}
        step={step}
        value={current}
        data-slider-id={nodeId}
        aria-label={assumption.label}
        onChange={(e) => updateAssumption(nodeId, Number(e.target.value))}
      />
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 'var(--t-xs)',
          color: 'var(--aop-muted)',
        }}
      >
        <span>{formatNodeValue(assumption.min, assumption.unit)}</span>
        <span>{formatNodeValue(assumption.max, assumption.unit)}</span>
      </div>
    </div>
  );
}

function KpiTile({
  label,
  nodeId,
  subtitle,
  signed = false,
}: {
  label: string;
  nodeId: string;
  subtitle: string;
  signed?: boolean;
}) {
  const { result, inspectNode } = useAopGraph();
  const value = signed && result.has(nodeId) ? result.get(nodeId) : 0;
  const tone = value > 0 ? 'good' : value < 0 ? 'bad' : undefined;
  return (
    <div
      className="aop-kpi"
      role="button"
      tabIndex={0}
      onClick={() => inspectNode(nodeId)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inspectNode(nodeId);
        }
      }}
    >
      <div className="aop-kpi-lbl">
        <span>{label}</span>
      </div>
      <div className="aop-kpi-val" data-tone={tone}>
        <NodeNumber nodeId={nodeId} signed={signed} />
      </div>
      <div className="aop-kpi-sub">{subtitle}</div>
    </div>
  );
}

export default function DecisionView({
  space,
  onSelectSheetArtifact,
  onEditFact,
}: {
  space: UnifiedPlanSpace;
  onSelectSheetArtifact?: (sheet: AopSheetIndex) => void;
  /** Opens the editor for an estimated base fact, so an "ước" figure can be fixed where it shows. */
  onEditFact?: (key: aop.FactKey) => void;
}) {
  const { askAdvisor } = useCeo();
  const {
    company,
    adapter,
    result,
    explanations,
    impacts,
    setLens,
    setActiveSheet,
    signAopBaseline,
    intakeV2,
  } = useAopGraph();
  const guessed = guessedMoneyFacts(intakeV2.facts);

  const openSheet = (sheet: AopSheetIndex) => {
    if (onSelectSheetArtifact) {
      onSelectSheetArtifact(sheet);
      return;
    }
    setActiveSheet(sheet);
    setLens('sheet');
  };

  const worstRisk = [...impacts]
    .filter((i) => i.kind === 'risk')
    .sort((a, b) => a.netImpact - b.netImpact)[0];
  const breachedThresholds = company.thresholds.filter((t) => result.get(`thr.${t.id}.ok`) !== 1);
  const runwayText = formatNodeValue(result.get('cash.minRunwayMonths'), 'months');

  const cashShort = result.get('cash.minRunwayMonths') < 0;
  const cashShortText = aop.describeCashShort(result.get('cash.firstShortMonth'));
  const runwayClause = cashShort ? cashShortText : `tiền mặt đủ chi thấp nhất là ${runwayText}`;

  const nextQuestion = cashShort
    ? `Khi ${cashShortText}, cần vay hay giãn chi những khoản nào trước khi chốt bản kế hoạch đầu năm ${company.fiscalYear}?`
    : breachedThresholds.length > 0
      ? `Cần chỉnh giả định nào để đưa "${breachedThresholds[0].label}" về vùng an toàn mà không hụt lãi ròng?`
      : result.get('capacity.breach') === 1
        ? `Nên đầu tư mở thêm ${company.capacity.resourceName} từ tháng mấy để không lỡ ${aop.fmtNumber(result.get('capacity.blockedUnits'))} ${adapter.vocabulary.outputUnit}?`
        : worstRisk
          ? `Nếu "${worstRisk.title}" xảy ra làm lãi ròng ${worstRisk.netImpact < 0 ? 'giảm' : 'tăng'} ${aop.fmtMoney(Math.abs(worstRisk.netImpact))}, phương án ứng phó nào cần chuẩn bị trước?`
          : `Với mức tiền mặt đủ chi thấp nhất ${runwayText}, đã đủ yên tâm chốt bản kế hoạch đầu năm ${company.fiscalYear} chưa?`;

  const renderToday = () => {
    const quickLeverCandidates = [
      'dso_days',
      'dio_days',
      'price_delta',
      'existing_growth_delta',
      'input_cost_delta',
      'capacity.fillRate',
      'retention.renewRate',
      'retention.monthlyChurn',
      'ops.returnRate',
      'project.scopeCreepPct',
    ];
    const activeLevers = quickLeverCandidates.filter((id) =>
      company.assumptions.some((a) => a.id === id),
    );
    const fallbackLevers =
      activeLevers.length > 0
        ? activeLevers.slice(0, 4)
        : company.assumptions.slice(0, 4).map((a) => a.id);

    return (
      <>
        <section
          className="aop-card aop-hero"
          aria-label="Điểm tựa quyết định trong 5 phút đầu"
          style={{ borderColor: 'var(--aop-brand-bd)' }}
        >
          <div className="aop-card-body">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <strong style={{ fontSize: 'var(--t-sm)' }}>
                  {guessed.length > 0 ? 'Với bộ số đang ước' : 'Với bộ số hiện tại'}, {runwayClause}
                  {worstRisk
                    ? `, rủi ro lớn nhất cần canh là "${worstRisk.title}" (${aop.fmtMoney(worstRisk.netImpact, { signed: true })}).`
                    : '.'}
                </strong>
                <span style={{ fontSize: 'var(--t-xs)', color: 'var(--aop-ink-2)' }}>
                  Câu hỏi tiếp theo: {nextQuestion}
                </span>
              </div>
              {onSelectSheetArtifact ? (
                <div className="aop-bar-group">
                  <button type="button" className="aop-btn" onClick={() => openSheet(6)}>
                    <span>Xem bảng 6: Tiền mặt và lãi lỗ</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                  <button type="button" className="aop-btn" onClick={() => openSheet(7)}>
                    <span>Xem bảng 7: Rủi ro và {thresholdWords(company)}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="aop-bar-group">
                  <button
                    type="button"
                    className="aop-btn"
                    onClick={() => askAdvisor(nextQuestion)}
                  >
                    <MessageSquare size={13} aria-hidden="true" />
                    <span>Hỏi quân sư</span>
                  </button>
                  <button type="button" className="aop-btn" onClick={() => openSheet(6)}>
                    <span>Xem bảng lãi lỗ và tiền mặt</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="aop-kpi-grid">
          <KpiTile
            label={`Doanh thu năm ${company.fiscalYear}`}
            nodeId="pl.revenue"
            subtitle="Khớp từ bảng hàng bán đến bảng tiền mặt"
          />
          <KpiTile
            label={guessed.length > 0 ? 'Lãi ròng sau thuế (ước)' : 'Lãi ròng sau thuế'}
            nodeId="pl.net"
            subtitle={
              guessed.length > 0
                ? `Tính từ số ước: ${joinFactNames(guessed)}`
                : 'Đã trừ khấu hao, lãi vay và thuế'
            }
          />
          <KpiTile
            label="Dòng tiền ròng năm"
            nodeId="cash.netAnnual"
            signed
            subtitle={`Hằng năm ${aop.fmtMoney(result.get('cash.recurring'), { signed: true })} · Một lần ${aop.fmtMoney(result.get('cash.oneOff'), { signed: true })}`}
          />
          <KpiTile
            label="Tiền mặt đủ chi thấp nhất"
            nodeId="cash.minRunwayMonths"
            subtitle={
              result.get('cash.end') < 0
                ? `Cuối năm thiếu ${aop.fmtMoney(-result.get('cash.end'))}`
                : `Cuối năm còn ${aop.fmtMoney(result.get('cash.end'))}`
            }
          />
        </div>

        {guessed.length > 0 && (
          <div className="aop-est-row" role="note" aria-label="Lãi lỗ cả năm là số ước">
            <span>
              Lãi hay lỗ cả năm đang là số ước vì {joinFactNames(guessed)} chưa phải số của công ty.
              Sửa số nào thì lãi lỗ tính lại ngay.
            </span>
            {onEditFact && (
              <span className="aop-bar-group">
                {guessed.map((k) => (
                  <button key={k} type="button" className="aop-btn" onClick={() => onEditFact(k)}>
                    Sửa {FACT_PLAIN_NAME[k]}
                  </button>
                ))}
              </span>
            )}
          </div>
        )}

        <div className="aop-grid-2">
          <section className="aop-card" aria-label="Vì sao ra con số này">
            <div className="aop-card-hd">
              <span className="aop-card-title">Vì sao ra con số này</span>
            </div>
            <div className="aop-card-body">
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 'var(--t-sm)',
                }}
              >
                {explanations.map((sentence, idx) => (
                  <li key={idx}>{sentence}</li>
                ))}
              </ul>

              <div
                className="aop-table-wrap"
                role="region"
                tabIndex={0}
                aria-label={`${aop.capFirst(thresholdWords(company))} hôm nay`}
                style={{ marginTop: 6 }}
              >
                <table
                  className="aop-table"
                  aria-label={`${aop.capFirst(thresholdWords(company))} hôm nay`}
                >
                  <thead>
                    <tr>
                      <th scope="col" className="al-l">
                        Ngưỡng kiểm soát
                      </th>
                      <th scope="col">Mốc giới hạn</th>
                      <th scope="col">Hiện tại</th>
                      <th scope="col" className="al-l">
                        Trạng thái
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {company.thresholds.map((thr) => {
                      const ok = result.get(`thr.${thr.id}.ok`) === 1;
                      return (
                        <tr key={thr.id} data-threshold-id={thr.id} title={thr.reason}>
                          <td className="al-l">
                            <div>
                              <strong>{thr.label}</strong>
                            </div>
                            {thr.reason && (
                              <small style={{ color: 'var(--aop-muted)', display: 'block' }}>
                                {thr.reason}
                              </small>
                            )}
                          </td>
                          <td>
                            {thr.op} {formatNodeValue(thr.limit, thr.unit)}
                          </td>
                          <td>
                            <NodeNumber nodeId={`thr.${thr.id}.value`} />
                          </td>
                          <td className="al-l">
                            <ThresholdState id={thr.id} passes={ok} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="aop-card" aria-label="Thử đổi giả định">
            <div className="aop-card-hd">
              <span className="aop-card-title">Thử đổi giả định</span>
            </div>
            <div className="aop-card-body">
              {fallbackLevers.map((id) => (
                <AssumptionLever key={id} nodeId={id} />
              ))}
            </div>
          </section>
        </div>
      </>
    );
  };

  const renderGrowth = () => {
    const bridgeComps = aop.BRIDGE_COMPONENTS[adapter.bridgeKind];
    const growthCandidates = [
      ...adapter.growthVariables,
      'price_delta',
      'existing_growth_delta',
      'ms.scopeChange',
    ];
    const uniqueGrowthLevers = Array.from(new Set(growthCandidates)).filter((id) =>
      company.assumptions.some((a) => a.id === id),
    );

    return (
      <>
        <div className="aop-kpi-grid">
          <KpiTile
            label="Doanh thu năm trước"
            nodeId="bridge.base"
            subtitle="Mức thực thu kỳ trước làm mốc so sánh"
          />
          <KpiTile
            label="Mức tăng so với năm trước"
            nodeId="bridge.total"
            signed
            subtitle="Cộng khớp từng khoản tăng giảm"
          />
          <KpiTile
            label="Doanh thu dự kiến năm nay"
            nodeId="pl.revenue"
            subtitle="Tổng doanh thu theo kịch bản đang chọn"
          />
          <KpiTile
            label={aop.peakCapacityLabel(company.capacity.resourceName)}
            nodeId="capacity.peakUtil"
            subtitle={`Vượt công suất: ${aop.fmtNumber(result.get('capacity.blockedUnits'))} ${adapter.vocabulary.outputUnit}`}
          />
        </div>

        <div className="aop-grid-2">
          <section className="aop-card" aria-label="Nguồn tăng doanh thu và nhóm khách trọng tâm">
            <div className="aop-card-hd">
              <span className="aop-card-title">Doanh thu tăng từ đâu và nên bán cho ai</span>
              <button type="button" className="aop-btn" onClick={() => openSheet(2)}>
                <span>Xem vì sao doanh thu thay đổi</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
            <div className="aop-card-body">
              <p style={{ margin: 0, fontSize: 'var(--t-sm)' }}>
                {explanations[1] ?? explanations[0]}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {bridgeComps.map((comp) => {
                  const id = `bridge.${comp}`;
                  if (!result.has(id)) {
                    return null;
                  }
                  const val = result.get(id);
                  return (
                    <span
                      key={comp}
                      className="aop-badge"
                      data-tone={val > 0 ? 'good' : val < 0 ? 'bad' : undefined}
                    >
                      {aop.bridgeLabel(comp, company.archetype, company.sector)}:{' '}
                      <NodeNumber nodeId={id} signed />
                    </span>
                  );
                })}
              </div>

              <div className="aop-grid-2" style={{ marginTop: 6 }}>
                <div style={{ fontSize: 12 }}>
                  <strong>Nhóm khách nên tập trung:</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {company.market.icp.map((icp) => (
                      <li key={icp.id}>
                        {icp.name} (khoảng {aop.fmtNumber(icp.size)} khách, mức phù hợp{' '}
                        {aop.fmtPct(icp.fit, 0)})
                      </li>
                    ))}
                  </ul>
                </div>
                <div style={{ fontSize: 12 }}>
                  <strong>Nhóm khách không nên nhận:</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {company.market.antiPersona.map((ap) => (
                      <li key={ap.id}>
                        {ap.name}: {ap.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <section className="aop-card" aria-label="Thử đổi giả định tăng trưởng">
            <div className="aop-card-hd">
              <span className="aop-card-title">Thử đổi giả định tăng trưởng</span>
            </div>
            <div className="aop-card-body">
              {uniqueGrowthLevers.map((id) => (
                <AssumptionLever key={id} nodeId={id} />
              ))}
              <div style={{ fontSize: 12 }}>
                <strong>
                  Từ tiếp cận đến chốt đơn (tỷ lệ quay lại{' '}
                  {aop.fmtPct(company.market.retention.rate, 0)} sau{' '}
                  {company.market.retention.periodMonths} tháng):
                </strong>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {company.market.funnel.map((stage) => (
                    <span key={stage.stage} className="aop-badge">
                      {stage.stage}: {aop.fmtNumber(stage.count)} ({aop.fmtPct(stage.conv, 0)})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </>
    );
  };

  const renderLeaks = () => {
    const leakLevers = [
      'dso_days',
      'dio_days',
      'dpo_days',
      'wc.deadStockRate',
      'ops.returnRate',
      'project.scopeCreepPct',
      'input_cost_delta',
      'input_cost_passthrough',
    ].filter((id) => company.assumptions.some((a) => a.id === id));

    return (
      <>
        <div className="aop-kpi-grid">
          <KpiTile label="Tổng lãi gộp" nodeId="pl.gross" subtitle="Trước chi phí vận hành" />
          <KpiTile
            label={`Tổng ${adapter.vocabulary.costOfSales}`}
            nodeId="pl.cogs"
            subtitle="Chi phí trực tiếp để làm ra hàng hoặc dịch vụ"
          />
          <KpiTile
            label="Tiền nằm trong hàng tồn và công nợ"
            nodeId="cash.workingCapital.recurring"
            signed
            subtitle={(() => {
              const oneOff = result.get('cash.workingCapital.oneOff');
              const arOneOff =
                (result.has('wc.arCurrent.month.12') ? result.get('wc.arCurrent.month.12') : 0) -
                (result.has('wc.ar.month.12') ? result.get('wc.ar.month.12') : 0);
              const invOneOff =
                (result.has('wc.invCurrent.month.12') ? result.get('wc.invCurrent.month.12') : 0) -
                (result.has('wc.inv.month.12') ? result.get('wc.inv.month.12') : 0);
              if (oneOff > 0) {
                const amt = aop.fmtMoney(oneOff);
                if (arOneOff > 0 && invOneOff > 0) {
                  return `Thu thêm ${amt} một lần nhờ thu tiền khách sớm hơn và giảm hàng tồn kho`;
                }
                if (arOneOff > 0 && invOneOff < 0) {
                  return `Thu thêm ${amt} một lần nhờ thu tiền khách sớm hơn (đã trừ phần tăng hàng tồn kho)`;
                }
                if (invOneOff > 0 && arOneOff < 0) {
                  return `Thu thêm ${amt} một lần nhờ giảm hàng tồn kho (đã trừ phần khách trả tiền chậm hơn)`;
                }
                if (arOneOff > 0) {
                  return `Thu thêm ${amt} một lần nhờ thu tiền khách sớm hơn`;
                }
                if (invOneOff > 0) {
                  return `Thu thêm ${amt} một lần nhờ giảm hàng tồn kho`;
                }
                return `Thu thêm ${amt} một lần từ thay đổi hạn thanh toán và tồn kho`;
              }
              if (oneOff < 0) {
                const amt = aop.fmtMoney(Math.abs(oneOff));
                if (arOneOff < 0 && invOneOff < 0) {
                  return `Chi thêm ${amt} một lần do khách trả tiền chậm hơn và tăng hàng tồn kho`;
                }
                if (arOneOff < 0 && invOneOff > 0) {
                  return `Chi thêm ${amt} một lần do khách trả tiền chậm hơn (dù đã giảm hàng tồn kho)`;
                }
                if (invOneOff < 0 && arOneOff > 0) {
                  return `Chi thêm ${amt} một lần do tăng hàng tồn kho (dù đã thu tiền khách sớm hơn)`;
                }
                if (arOneOff < 0) {
                  return `Chi thêm ${amt} một lần do khách trả tiền chậm hơn`;
                }
                if (invOneOff < 0) {
                  return `Chi thêm ${amt} một lần do tăng hàng tồn kho`;
                }
                return `Chi thêm ${amt} một lần do thay đổi hạn thanh toán và tồn kho`;
              }
              if (arOneOff !== 0 || invOneOff !== 0) {
                return 'Khoản thu, chi một lần từ thay đổi hạn thu tiền và tồn kho tự bù trừ về 0 đồng';
              }
              return 'Không phát sinh thu, chi một lần từ thay đổi hạn thu tiền và tồn kho';
            })()}
          />
          <KpiTile
            label="Tiền khách đóng trước / tiền mặt"
            nodeId="wc.deferredShareOfCash"
            subtitle="Tỷ lệ tiền trong két cần giữ để phục vụ khách"
          />
        </div>

        <div className="aop-grid-2">
          <section className="aop-card" aria-label="Lãi trên từng mặt hàng và lượng vượt công suất">
            <div className="aop-card-hd">
              <span className="aop-card-title">Lãi trên từng mặt hàng và lượng vượt công suất</span>
              <button type="button" className="aop-btn" onClick={() => openSheet(1)}>
                <span>Xem bảng danh mục hàng bán</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
            <div className="aop-card-body">
              <div className="aop-table-wrap">
                <table className="aop-table" aria-label="Bảng biên lợi nhuận từng mặt hàng">
                  <thead>
                    <tr>
                      <th className="al-l">Mặt hàng hoặc gói</th>
                      <th>Giá thực thu</th>
                      <th>Giá vốn / đơn vị</th>
                      <th>Lãi gộp / đơn vị</th>
                      <th>Vượt công suất</th>
                    </tr>
                  </thead>
                  <tbody>
                    {company.items.map((it) => {
                      const k = aop.itemKey(it.id);
                      const margin = result.get(`item.${k}.unitMargin`);
                      const price = result.get(`item.${k}.price`);
                      const marginPct = price > 0 ? margin / price : 0;
                      return (
                        <tr key={it.id}>
                          <td className="al-l">
                            <strong>{it.name}</strong>{' '}
                            <small style={{ color: 'var(--aop-muted)' }}>
                              ({aop.fmtPct(marginPct, 1)})
                            </small>
                          </td>
                          <td>
                            <NodeNumber nodeId={`item.${k}.price`} />
                          </td>
                          <td>
                            <NodeNumber nodeId={`item.${k}.unitCost`} />
                          </td>
                          <td className={margin <= 0 ? 'aop-neg' : ''}>
                            <NodeNumber nodeId={`item.${k}.unitMargin`} />
                          </td>
                          <td>
                            <NodeNumber nodeId={`item.${k}.blocked`} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="aop-card" aria-label="Thử đổi công nợ, tồn kho và giá đầu vào">
            <div className="aop-card-hd">
              <span className="aop-card-title">Thử đổi công nợ, tồn kho và giá đầu vào</span>
            </div>
            <div className="aop-card-body">
              {(leakLevers.length > 0
                ? leakLevers
                : company.assumptions.slice(0, 4).map((a) => a.id)
              ).map((id) => (
                <AssumptionLever key={id} nodeId={id} />
              ))}
            </div>
          </section>
        </div>
      </>
    );
  };

  const renderAop = () => {
    const signed = company.signedAopSnapshot;
    return (
      <>
        <section className="aop-card" aria-label="Tổng quan kế hoạch năm">
          <div className="aop-card-hd">
            <div>
              <span className="aop-card-title">
                Kế hoạch năm {company.fiscalYear} gồm 7 bảng số liệu liên kết
              </span>
              <div style={{ fontSize: 11.8, color: 'var(--aop-muted)', marginTop: 2 }}>
                {explanations.join(' ')}
              </div>
            </div>
            <button
              type="button"
              className="aop-btn"
              data-variant="ceo"
              onClick={() => signAopBaseline('CEO')}
            >
              <FileCheck2 size={14} aria-hidden="true" />
              <span>{signed ? 'Chốt lại bản kế hoạch đầu năm' : 'Chốt bản kế hoạch đầu năm'}</span>
            </button>
          </div>
        </section>

        <SheetView />
      </>
    );
  };

  return (
    <>
      {space === 'today' && renderToday()}
      {space === 'growth' && renderGrowth()}
      {space === 'leaks' && renderLeaks()}
      {space === 'aop' && renderAop()}
    </>
  );
}
