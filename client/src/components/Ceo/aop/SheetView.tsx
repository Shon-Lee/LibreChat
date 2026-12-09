import { Download, FileCheck2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import { buildSheetDelimited, capexRows } from './companyBridge';
import { triggerTextDownload } from './ChallengeBox';
import type { AopSheetIndex } from './GraphProvider';
import { formatNodeValue, useAopGraph } from './GraphProvider';
import NodeNumber from './NodeNumber';

export const SHEET_TABS: Array<{ index: AopSheetIndex; short: string; title: string }> = [
  { index: 1, short: '1. Danh mục', title: 'Bảng 1: Danh mục hàng bán, dịch vụ và lãi trên từng đơn vị' },
  { index: 2, short: '2. Vì sao doanh thu thay đổi', title: 'Bảng 2: Vì sao doanh thu tăng hay giảm so với năm trước' },
  { index: 3, short: '3. Công suất', title: 'Bảng 3: So sánh 3 kịch bản và giới hạn công suất thực tế' },
  { index: 4, short: '4. Lịch 12 tháng', title: 'Bảng 4: Rút kinh nghiệm năm cũ và lịch phối hợp 12 tháng' },
  { index: 5, short: '5. Chi phí và nhân sự', title: 'Bảng 5: Chi vận hành hằng năm, mua sắm tài sản và nhân sự' },
  { index: 6, short: '6. Lãi lỗ và tiền', title: 'Bảng 6: Đối chiếu bản chốt đầu năm với dự báo lãi lỗ và tiền mặt 12 tháng' },
  { index: 7, short: '7. Rủi ro và ngưỡng', title: 'Bảng 7: Các rủi ro, cơ hội và 5 ngưỡng an toàn' },
];

const SIX_P_LABELS: Record<string, string> = {
  product: 'Sản phẩm',
  price: 'Giá bán',
  place: 'Kênh phân phối',
  promotion: 'Tiếp thị',
  people: 'Con người',
  process: 'Quy trình',
};

export default function SheetView({ standaloneSheet }: { standaloneSheet?: AopSheetIndex } = {}) {
  const {
    company,
    adapter,
    result,
    scenarioResults,
    explanations,
    impacts,
    activeSheet,
    setActiveSheet,
    toggleRiskOpp,
    signAopBaseline,
    setExpandMonth,
    updateThresholdLimit,
    inspectNode,
  } = useAopGraph();

  const viewSheet = standaloneSheet ?? activeSheet;
  const currentTab = SHEET_TABS.find((t) => t.index === viewSheet) ?? SHEET_TABS[0];

  const handleExport = (ext: 'tsv' | 'csv') => {
    const sep = ext === 'tsv' ? '\t' : ',';
    const content = buildSheetDelimited(viewSheet, company, result, sep);
    const mime =
      ext === 'tsv'
        ? 'text/tab-separated-values;charset=utf-8'
        : 'text/csv;charset=utf-8';
    triggerTextDownload(`ke-hoach-nam-${company.fiscalYear}-bang-${viewSheet}.${ext}`, content, mime);
  };

  const renderSheet1 = () => (
    <div className="aop-table-wrap">
      <table className="aop-table" aria-label="Bảng 1 danh mục hàng bán">
        <thead>
          <tr>
            <th className="al-l">Mã</th>
            <th className="al-l">Nhóm</th>
            <th className="al-l">Mặt hàng hoặc gói</th>
            <th>Năm trước ({adapter.vocabulary.outputUnit})</th>
            <th>Nhu cầu dự kiến</th>
            <th>Thực bán</th>
            <th>Vượt công suất</th>
            <th>Giá thực thu</th>
            <th>{aop.capFirst(adapter.vocabulary.costOfSales)} / đơn vị</th>
            <th>Lãi gộp / đơn vị</th>
            <th>Doanh thu ghi nhận</th>
          </tr>
        </thead>
        <tbody>
          {company.items.map((item) => {
            const k = aop.itemKey(item.id);
            const blocked = result.get(`item.${k}.blocked`);
            return (
              <tr key={item.id}>
                <td className="al-l">
                  <strong>{item.id}</strong>
                </td>
                <td className="al-l">{item.group}</td>
                <td className="al-l">
                  {item.name}{' '}
                  {item.isNew && (
                    <span className="aop-badge" data-tone="brand">
                      Mới
                    </span>
                  )}
                  {item.billing.mode === 'upfront' && (
                    <span className="aop-badge" data-tone="warn">
                      Thu trước {item.billing.serviceMonths}T
                    </span>
                  )}
                </td>
                <td>{aop.fmtNumber(item.base.volume)}</td>
                <td>
                  <NodeNumber nodeId={`item.${k}.demand`} />
                </td>
                <td>
                  <NodeNumber nodeId={`item.${k}.volume`} />
                </td>
                <td className={blocked > 0 ? 'aop-neg' : ''}>
                  <NodeNumber nodeId={`item.${k}.blocked`} />
                </td>
                <td>
                  <NodeNumber nodeId={`item.${k}.price`} />
                </td>
                <td>
                  <NodeNumber nodeId={`item.${k}.unitCost`} />
                </td>
                <td>
                  <NodeNumber nodeId={`item.${k}.unitMargin`} />
                </td>
                <td>
                  <NodeNumber nodeId={`item.${k}.revenue`} />
                </td>
              </tr>
            );
          })}
          <tr className="row-tot">
            <td className="al-l" colSpan={6}>
              Tổng cộng toàn danh mục (khớp bảng lãi lỗ)
            </td>
            <td>
              <NodeNumber nodeId="capacity.blockedUnits" />
            </td>
            <td colSpan={3}>
              Lãi gộp: <NodeNumber nodeId="pl.gross" />
            </td>
            <td>
              <NodeNumber nodeId="pl.revenue" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  const renderSheet2 = () => {
    const comps = aop.BRIDGE_COMPONENTS[adapter.bridgeKind];
    const bridgeTitle =
      adapter.bridgeKind === 'pvm'
        ? 'Các khoản làm doanh thu thay đổi: giá bán, sản lượng, cơ cấu hàng và mảng mới'
        : adapter.bridgeKind === 'mrr'
          ? 'Các khoản làm doanh thu gói định kỳ thay đổi (khách mới, nâng gói, hạ gói, rời bỏ)'
          : 'Các khoản làm doanh thu hợp đồng và đợt nghiệm thu thay đổi';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: 12.5 }}>{bridgeTitle}</strong>
          <span className="aop-badge" data-tone={result.get('bridge.gap') === 0 ? 'good' : 'bad'}>
            Chênh lệch kiểm tra cộng khớp: {aop.fmtMoney(result.get('bridge.gap'), { unit: 'dong' })}
          </span>
        </div>

        <p style={{ fontSize: 12.5, margin: 0, color: 'var(--aop-ink-2)' }}>
          {explanations[1] ?? explanations[0]}
        </p>

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Bảng 2 vì sao doanh thu thay đổi">
            <thead>
              <tr>
                <th className="al-l">Khoản làm doanh thu thay đổi</th>
                <th>Giá trị đóng góp</th>
                <th>Tỷ trọng trên doanh thu gốc</th>
                <th className="al-l">Ý nghĩa điều hành</th>
              </tr>
            </thead>
            <tbody>
              <tr className="row-sub">
                <td className="al-l">Doanh thu năm gốc</td>
                <td>
                  <NodeNumber nodeId="bridge.base" />
                </td>
                <td>100,0%</td>
                <td className="al-l">Mốc xuất phát thực thu của kỳ trước</td>
              </tr>
              {comps.map((comp) => {
                const nodeId = `bridge.${comp}`;
                if (!result.has(nodeId)) {
                  return null;
                }
                const val = result.get(nodeId);
                const base = result.get('bridge.base');
                const share = base > 0 ? val / base : 0;
                return (
                  <tr key={comp}>
                    <td className="al-l">{aop.bridgeLabel(comp)}</td>
                    <td className={val > 0 ? 'aop-pos' : val < 0 ? 'aop-neg' : ''}>
                      <NodeNumber nodeId={nodeId} signed />
                    </td>
                    <td>{aop.fmtPct(share, 1, true)}</td>
                    <td className="al-l">
                      {val > 0
                        ? 'Đóng góp kéo doanh thu đi lên'
                        : val < 0
                          ? 'Làm giảm doanh thu, cần xem lại giả định'
                          : 'Không phát sinh chênh lệch ở kịch bản hiện tại'}
                    </td>
                  </tr>
                );
              })}
              <tr className="row-sub">
                <td className="al-l">Tổng chênh lệch tăng trưởng</td>
                <td>
                  <NodeNumber nodeId="bridge.total" signed />
                </td>
                <td>
                  {aop.fmtPct(
                    result.get('bridge.base') > 0
                      ? result.get('bridge.total') / result.get('bridge.base')
                      : 0,
                    1,
                    true,
                  )}
                </td>
                <td className="al-l">Cộng gộp các khoản tăng giảm ở trên</td>
              </tr>
              <tr className="row-tot">
                <td className="al-l">Doanh thu dự kiến cả năm (khớp bảng danh mục và bảng lãi lỗ)</td>
                <td>
                  <NodeNumber nodeId="pl.revenue" />
                </td>
                <td>
                  {aop.fmtPct(
                    result.get('bridge.base') > 0
                      ? result.get('pl.revenue') / result.get('bridge.base')
                      : 1,
                    1,
                  )}
                </td>
                <td className="al-l">Một con số doanh thu thống nhất trên toàn bộ các bảng</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet3 = () => {
    const rows: Array<{ label: string; id: string }> = [
      { label: 'Doanh thu năm', id: 'pl.revenue' },
      { label: 'Lãi ròng sau thuế', id: 'pl.net' },
      { label: 'Dòng tiền ròng năm', id: 'cash.netAnnual' },
      { label: 'Tiền đủ chi thấp nhất', id: 'cash.minRunwayMonths' },
      { label: aop.peakCapacityLabel(company.capacity.resourceName), id: 'capacity.peakUtil' },
      { label: 'Số tháng vượt công suất', id: 'capacity.breachMonths' },
      { label: `Sản lượng vượt công suất (${adapter.vocabulary.outputUnit})`, id: 'capacity.blockedUnits' },
      { label: 'Vốn cần để mở thêm công suất', id: 'capacity.capexNeeded' },
      { label: 'Số ngưỡng vi phạm', id: 'thr.violations' },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="So sánh 3 kịch bản">
            <thead>
              <tr>
                <th className="al-l">Chỉ tiêu so sánh</th>
                <th>Thận trọng</th>
                <th>Chuẩn</th>
                <th>Bứt phá</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const unit = result.specs[r.id]?.unit ?? '';
                return (
                  <tr key={r.id}>
                    <td className="al-l">
                      <button
                        type="button"
                        className="aop-num-link"
                        onClick={() => inspectNode(r.id)}
                      >
                        {r.label}
                      </button>
                    </td>
                    <td>{formatNodeValue(scenarioResults.conservative.get(r.id), unit)}</td>
                    <td>
                      <strong>{formatNodeValue(scenarioResults.base.get(r.id), unit)}</strong>
                    </td>
                    <td>{formatNodeValue(scenarioResults.stretch.get(r.id), unit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {company.capacity.expandOptions.length > 0 && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 12 }}>Quyết định đầu tư mở thêm công suất:</strong>
            {company.capacity.expandOptions.map((opt) => {
              const expId = aop.expandId(opt.id);
              const curMonth = result.has(expId) ? Math.round(result.get(expId)) : 0;
              return (
                <label
                  key={opt.id}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                >
                  <span>
                    {opt.name} (+{aop.fmtNumber(opt.addCeiling)} {company.capacity.unitLabel}, vốn{' '}
                    {aop.fmtMoney(opt.capex)}, chờ {opt.leadMonths} tháng):
                  </span>
                  <select
                    className="aop-input"
                    aria-label={`Chọn tháng đầu tư ${opt.name}`}
                    value={curMonth}
                    onChange={(e) => setExpandMonth(opt.id, Number(e.target.value))}
                  >
                    <option value={0}>Chưa mở rộng</option>
                    {aop.MONTHS.map((m) => (
                      <option key={m} value={m}>
                        Giải ngân tháng {m}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        )}

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Tải năng lực 12 tháng">
            <thead>
              <tr>
                <th className="al-l">Năng lực {company.capacity.resourceName} ({company.capacity.unitLabel})</th>
                {aop.MONTHS.map((m) => (
                  <th key={m}>T{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="al-l">Nhu cầu đặt hàng</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('capacity.used', m)} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="al-l">Mức đáp ứng tối đa</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('capacity.ceiling', m)} />
                  </td>
                ))}
              </tr>
              <tr className="row-sub">
                <td className="al-l">Phần vượt quá công suất</td>
                {aop.MONTHS.map((m) => {
                  const overId = aop.monthId('capacity.over', m);
                  const over = result.get(overId);
                  return (
                    <td key={m} className={over > 0 ? 'aop-neg' : ''}>
                      <NodeNumber nodeId={overId} />
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet4 = () => {
    const q1Priority = company.calendar.find((c) => c.id === 'c_q1_priority');
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {q1Priority && (
          <div
            role="status"
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              background: 'var(--aop-good-soft)',
              border: '1px solid var(--aop-good-bd)',
              color: 'var(--aop-good)',
              fontSize: 12.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <strong>{q1Priority.label}</strong>
            <span>
              Bộ phận chủ trì: <strong>{q1Priority.dept}</strong> · Tháng {q1Priority.startMonth} đến
              Tháng {q1Priority.endMonth}
            </span>
          </div>
        )}
        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Kinh nghiệm rút ra từ năm trước">
          <thead>
            <tr>
              <th className="al-l">Mảng việc</th>
              <th className="al-l">Kinh nghiệm thực tế từ năm trước</th>
              <th className="al-l">Việc cụ thể sẽ làm năm nay</th>
              <th>Chỉ tiêu gắn kèm</th>
            </tr>
          </thead>
          <tbody>
            {company.sixP.map((row) => (
              <tr key={row.id}>
                <td className="al-l">
                  <strong>{SIX_P_LABELS[row.p] ?? row.p}</strong>
                </td>
                <td className="al-l">{row.lesson}</td>
                <td className="al-l">{row.action}</td>
                <td>
                  {row.nodeId && result.has(row.nodeId) ? (
                    <NodeNumber nodeId={row.nodeId} />
                  ) : (
                    <span>Toàn danh mục</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="aop-card">
        <div className="aop-card-hd">
          <span className="aop-card-title">Lịch phối hợp các bộ phận trong 12 tháng</span>
        </div>
        <div>
          <div className="aop-gantt-row" style={{ background: 'var(--aop-subtle)', fontWeight: 700 }}>
            <div className="aop-gantt-dept">Bộ phận và người phụ trách</div>
            <div className="aop-gantt-track">
              {aop.MONTHS.map((m) => (
                <div key={m} style={{ textAlign: 'center' }}>
                  T{m}
                </div>
              ))}
            </div>
          </div>
          {company.calendar.map((act) => (
            <div key={act.id} className="aop-gantt-row">
              <div className="aop-gantt-dept">
                <span>{act.dept}</span>
                <small style={{ fontWeight: 500, color: 'var(--aop-muted)' }}>{act.owner}</small>
              </div>
              <div className="aop-gantt-track">
                <div
                  className="aop-gantt-bar"
                  style={{
                    gridColumn: `${act.startMonth} / ${act.endMonth + 1}`,
                  }}
                  title={`${act.label} (Tháng ${act.startMonth} đến Tháng ${act.endMonth})`}
                >
                  {act.label}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
  };

  const renderSheet5 = () => {
    const opexLines = company.budget.filter((b) => !b.isCapex);
    const capexLines = capexRows(company, result);
    const plRevenue = result.get('pl.revenue');
    const totalPlOpex = result.get('pl.opex');
    const totalBudgetOpex = result.get('budget.opex');
    const headEnd = result.get('staff.headcount');
    const revPerHead = headEnd > 0 ? Math.round(plRevenue / headEnd) : 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="aop-bar-group">
          <span className="aop-badge" data-tone="brand">
            Tổng chi vận hành kịch bản (gồm lương): <NodeNumber nodeId="pl.opex" /> (
            {aop.fmtPct(plRevenue > 0 ? totalPlOpex / plRevenue : 0, 1)} doanh thu)
          </span>
          <span className="aop-badge" data-tone="good">
            Chi hoạt động thường xuyên: <NodeNumber nodeId="budget.opex" /> (
            {aop.fmtPct(plRevenue > 0 ? totalBudgetOpex / plRevenue : 0, 1)} doanh thu)
          </span>
          <span className="aop-badge" data-tone="warn">
            Mua sắm tài sản lớn (chi một lần, tách khỏi chi vận hành): <NodeNumber nodeId="capex.total" />
          </span>
          <span className="aop-badge">
            Doanh thu bình quân: {aop.fmtMoney(revPerHead)} / người
          </span>
        </div>

        <div className="aop-grid-2">
          <div className="aop-table-wrap">
            <table className="aop-table" aria-label="Chi phí vận hành hằng năm">
              <thead>
                <tr>
                  <th className="al-l">Khoản chi vận hành hằng năm</th>
                  <th className="al-l">Bộ phận</th>
                  <th>Kỳ chi</th>
                  <th>Số tiền</th>
                  <th>% doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {opexLines.map((line) => (
                  <tr key={line.id}>
                    <td className="al-l">{line.label}</td>
                    <td className="al-l">{line.dept}</td>
                    <td>
                      T{line.startMonth}-T{line.endMonth}
                    </td>
                    <td>{aop.fmtMoney(line.amount)}</td>
                    <td>{aop.fmtPct(plRevenue > 0 ? line.amount / plRevenue : 0, 1)}</td>
                  </tr>
                ))}
                <tr className="row-tot">
                  <td className="al-l" colSpan={3}>
                    Tổng chi hoạt động thường xuyên (không gồm mua sắm tài sản lớn)
                  </td>
                  <td>
                    <NodeNumber nodeId="budget.opex" />
                  </td>
                  <td>{aop.fmtPct(plRevenue > 0 ? totalBudgetOpex / plRevenue : 0, 1)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="aop-table-wrap">
            <table className="aop-table" aria-label="Chi mua sắm tài sản lớn một lần">
              <thead>
                <tr>
                  <th className="al-l">Khoản mua sắm tài sản lớn (chi một lần)</th>
                  <th className="al-l">Bộ phận</th>
                  <th>Tháng chi</th>
                  <th>Số vốn</th>
                </tr>
              </thead>
              <tbody>
                {capexLines.length === 0 ? (
                  <tr>
                    <td className="al-l" colSpan={4}>
                      Chưa có khoản mua sắm tài sản lớn nào trong năm.
                    </td>
                  </tr>
                ) : (
                  capexLines.map((line) => (
                    <tr key={line.id} data-capex-row={line.id}>
                      <td className="al-l">{line.label}</td>
                      <td className="al-l">{line.dept}</td>
                      <td>
                        {line.month == null ? (
                          (line.span ?? 'Chưa lên lịch')
                        ) : line.monthNode ? (
                          <button
                            type="button"
                            className="aop-num-link"
                            onClick={() => inspectNode(line.monthNode as string)}
                          >
                            T{line.month}
                          </button>
                        ) : (
                          `T${line.month}`
                        )}
                      </td>
                      <td>
                        {line.counted > 0 ? (
                          aop.fmtMoney(line.counted)
                        ) : (
                          <span className="aop-unspent">
                            Chưa chi
                            <small>dự kiến {aop.fmtMoney(line.planned)}</small>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
                <tr className="row-tot">
                  <td className="al-l" colSpan={3}>
                    Tổng vốn mua sắm tài sản cả năm (gồm mở thêm công suất, không cộng vào chi vận hành)
                  </td>
                  <td>
                    <NodeNumber nodeId="capex.total" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Nhân sự và quỹ lương">
            <thead>
              <tr>
                <th className="al-l">Bộ phận</th>
                <th className="al-l">Tính vào khoản nào</th>
                <th>Nhân sự đầu năm</th>
                <th>Dự kiến cuối năm</th>
                <th>Tháng tuyển</th>
                <th>Chi phí / người / tháng</th>
              </tr>
            </thead>
            <tbody>
              {company.staff.map((dept) => (
                <tr key={dept.id}>
                  <td className="al-l">
                    <strong>{dept.name}</strong>
                  </td>
                  <td className="al-l">
                    {dept.costBucket === 'opex'
                      ? 'Quỹ lương vận hành hằng năm'
                      : 'Đã tính trong giá vốn sản phẩm'}
                  </td>
                  <td>{aop.fmtNumber(dept.headcountBase)}</td>
                  <td>{aop.fmtNumber(dept.headcountPlan)}</td>
                  <td>Tháng {dept.hireMonth}</td>
                  <td>{aop.fmtMoney(dept.monthlyCostPerHead)}</td>
                </tr>
              ))}
              <tr className="row-tot">
                <td className="al-l" colSpan={3}>
                  Tổng nhân sự cuối năm: <NodeNumber nodeId="staff.headcount" /> người
                </td>
                <td colSpan={3}>
                  Tổng quỹ lương vận hành năm: <NodeNumber nodeId="staff.payroll" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet6 = () => {
    const signed = company.signedAopSnapshot;
    const actualMonths = new Set(company.actuals.map((a) => a.month));
    const plRows: Array<{ id: string; label: string; highlight?: 'sub' | 'tot' }> = [
      { id: 'pl.revenue', label: 'Doanh thu ghi nhận', highlight: 'sub' },
      { id: 'pl.cogs', label: aop.capFirst(adapter.vocabulary.costOfSales) },
      { id: 'pl.gross', label: 'Lãi gộp', highlight: 'sub' },
      { id: 'pl.opex', label: 'Chi phí vận hành (gồm lương)' },
      { id: 'pl.depreciation', label: 'Khấu hao tài sản' },
      { id: 'pl.ebit', label: 'Lợi nhuận hoạt động' },
      { id: 'pl.interest', label: 'Chi phí lãi vay' },
      { id: 'pl.tax', label: 'Thuế thu nhập doanh nghiệp' },
      { id: 'pl.net', label: 'Lãi ròng sau thuế', highlight: 'tot' },
      { id: 'cash.netAnnual', label: 'Dòng tiền ròng cả năm', highlight: 'tot' },
    ];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '10px 12px',
            borderRadius: 10,
            background: 'var(--aop-subtle)',
            border: '1px solid var(--aop-border)',
          }}
        >
          <div style={{ fontSize: 12 }}>
            {signed ? (
              <span>
                <strong>Bản kế hoạch đầu năm đã chốt</strong> (bởi {signed.signedBy}, ngày{' '}
                {aop.fmtDateVN(signed.signedAt)}): Doanh thu gốc {aop.fmtMoney(signed.revenue)} · Lãi ròng gốc{' '}
                {aop.fmtMoney(signed.net)} · Chênh lệch dự báo hiện tại so với bản đầu năm:{' '}
                <strong className={result.get('pl.net') - signed.net >= 0 ? 'aop-pos' : 'aop-neg'}>
                  {aop.fmtMoney(result.get('pl.net') - signed.net, { signed: true })}
                </strong>
              </span>
            ) : (
              <span>
                <strong>Chưa chốt bản kế hoạch đầu năm.</strong> Bấm &ldquo;Chốt bản kế hoạch đầu năm&rdquo; để lưu mốc gốc, sau đó bảng dự báo bên dưới sẽ tự tính chênh lệch khi số liệu thay đổi.
              </span>
            )}
          </div>
          <button
            type="button"
            className="aop-btn"
            data-variant="ceo"
            onClick={() => signAopBaseline('CEO')}
          >
            <FileCheck2 size={13} aria-hidden="true" />
            <span>{signed ? 'Chốt lại bản kế hoạch đầu năm' : 'Chốt bản kế hoạch đầu năm'}</span>
          </button>
        </div>

        <div className="aop-bar-group">
          <span className="aop-badge" data-tone="good">
            Dòng tiền lặp lại hằng năm: <NodeNumber nodeId="cash.recurring" signed />
          </span>
          <span className="aop-badge" data-tone="warn">
            Tiền thu, chi một lần do mua tài sản hoặc thay đổi thời hạn thanh toán:{' '}
            <NodeNumber nodeId="cash.oneOff" signed />
          </span>
          <span className="aop-badge" data-tone="brand">
            Tiền cuối năm: <NodeNumber nodeId="cash.end" /> · Đủ chi thấp nhất:{' '}
            <NodeNumber nodeId="cash.minRunwayMonths" />
          </span>
        </div>

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Báo cáo lãi lỗ và dòng tiền theo quý">
            <thead>
              <tr>
                <th className="al-l">Chỉ tiêu lãi lỗ và tiền mặt</th>
                <th>Cả năm {company.fiscalYear}</th>
                <th>Quý 1</th>
                <th>Quý 2</th>
                <th>Quý 3</th>
                <th>Quý 4</th>
                {signed && <th>Chênh so với bản đầu năm</th>}
              </tr>
            </thead>
            <tbody>
              {plRows.map((row) => {
                const signedRef =
                  signed && row.id === 'pl.revenue'
                    ? signed.revenue
                    : signed && row.id === 'pl.gross'
                      ? signed.gross
                      : signed && row.id === 'pl.net'
                        ? signed.net
                        : signed && row.id === 'cash.netAnnual'
                          ? signed.netAnnual
                          : null;
                return (
                  <tr
                    key={row.id}
                    className={
                      row.highlight === 'tot' ? 'row-tot' : row.highlight === 'sub' ? 'row-sub' : undefined
                    }
                  >
                    <td className="al-l">{row.label}</td>
                    <td>
                      <NodeNumber nodeId={row.id} />
                    </td>
                    <td>
                      <NodeNumber nodeId={aop.quarterId(row.id, 1)} />
                    </td>
                    <td>
                      <NodeNumber nodeId={aop.quarterId(row.id, 2)} />
                    </td>
                    <td>
                      <NodeNumber nodeId={aop.quarterId(row.id, 3)} />
                    </td>
                    <td>
                      <NodeNumber nodeId={aop.quarterId(row.id, 4)} />
                    </td>
                    {signed && (
                      <td>
                        {signedRef != null
                          ? aop.fmtMoney(result.get(row.id) - signedRef, { signed: true })
                          : '-'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="aop-table-wrap">
          <table className="aop-table" aria-label="Đường tiền mặt cuốn chiếu 12 tháng">
            <thead>
              <tr>
                <th className="al-l">Dòng tiền 12 tháng (số liệu đến {aop.fmtDateVN(company.asOf)})</th>
                {aop.MONTHS.map((m) => (
                  <th key={m}>
                    T{m} ({actualMonths.has(m) ? 'Đã chốt' : 'Dự báo'})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="al-l">Tiền từ vận hành</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.operating.recurring', m)} signed />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="al-l">Vốn lưu động theo tăng trưởng</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.workingCapital.recurring', m)} signed />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="al-l">Vốn lưu động một lần (đổi hạn nợ và tồn kho)</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.workingCapital.oneOff', m)} signed />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="al-l">Tiền khách đóng trước chưa ghi nhận</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.deferredRevenueIn.recurring', m)} signed />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="al-l">Chi mua sắm tài sản lớn (một lần)</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.capex.oneOff', m)} signed />
                  </td>
                ))}
              </tr>
              <tr className="row-sub">
                <td className="al-l">Dòng tiền ròng trong tháng</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.net', m)} signed />
                  </td>
                ))}
              </tr>
              <tr className="row-tot">
                <td className="al-l">Số dư tiền cuối tháng</td>
                {aop.MONTHS.map((m) => (
                  <td key={m}>
                    <NodeNumber nodeId={aop.monthId('cash.balance', m)} />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderSheet7 = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="aop-bar-group">
        <span className="aop-badge" data-tone="brand">
          Tổng cộng {company.riskOpps.length} tình huống ({company.riskOpps.filter((r) => r.on).length} đang bật thử)
        </span>
        <span className="aop-badge" data-tone={result.get('risk.net') >= 0 ? 'good' : 'bad'}>
          Tác động ròng lên lãi ròng khi bật: <NodeNumber nodeId="risk.net" signed />
        </span>
      </div>

      <div className="aop-table-wrap">
        <table className="aop-table" aria-label="Bảng 7 rủi ro và cơ hội">
          <thead>
            <tr>
              <th className="al-c">Bật</th>
              <th className="al-l">Loại</th>
              <th className="al-l">Tình huống rủi ro hoặc cơ hội</th>
              <th className="al-l">Người phụ trách</th>
              <th>Khả năng xảy ra</th>
              <th>Ảnh hưởng lãi ròng</th>
              <th>Ảnh hưởng dòng tiền</th>
              <th>Đổi số tháng đủ chi</th>
              <th>Mức ảnh hưởng bình quân</th>
            </tr>
          </thead>
          <tbody>
            {company.riskOpps.map((item) => {
              const imp = impacts.find((i) => i.id === item.id);
              return (
                <tr key={item.id}>
                  <td className="al-c">
                    <input
                      type="checkbox"
                      checked={item.on}
                      aria-label={`Bật tắt ${item.title}`}
                      onChange={() => toggleRiskOpp(item.id)}
                    />
                  </td>
                  <td className="al-l">
                    <span
                      className="aop-badge"
                      data-tone={item.kind === 'opportunity' ? 'good' : 'bad'}
                    >
                      {item.kind === 'opportunity' ? 'Cơ hội' : 'Rủi ro'}
                    </span>
                  </td>
                  <td className="al-l">
                    <strong>{item.title}</strong>
                  </td>
                  <td className="al-l">{item.owner ?? adapter.departments[0]}</td>
                  <td>{aop.fmtPct(item.probability, 0)}</td>
                  <td className={(imp?.netImpact ?? 0) >= 0 ? 'aop-pos' : 'aop-neg'}>
                    {aop.fmtMoney(imp?.netImpact ?? 0, { signed: true })}
                  </td>
                  <td className={(imp?.cashImpact ?? 0) >= 0 ? 'aop-pos' : 'aop-neg'}>
                    {aop.fmtMoney(imp?.cashImpact ?? 0, { signed: true })}
                  </td>
                  <td>{formatNodeValue(imp?.runwayImpact ?? 0, 'months', true)}</td>
                  <td>{aop.fmtMoney(imp?.expectedNet ?? 0, { signed: true })}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="aop-table-wrap">
        <table className="aop-table" aria-label="Bảng 5 ngưỡng an toàn bắt buộc">
          <thead>
            <tr>
              <th className="al-l">5 ngưỡng an toàn của doanh nghiệp</th>
              <th>Điều kiện</th>
              <th>Giá trị hiện tại</th>
              <th className="al-l">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {company.thresholds.map((thr) => {
              const ok = result.get(`thr.${thr.id}.ok`) === 1;
              const isPct = thr.unit === '%' || thr.unit === 'ratio';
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
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span>{thr.op}</span>
                      <input
                        type="number"
                        className="aop-input"
                        style={{ width: 78, textAlign: 'right', padding: '3px 6px' }}
                        step={isPct ? 1 : 0.5}
                        aria-label={`Ngưỡng ${thr.label}`}
                        value={isPct ? Math.round(thr.limit * 1000) / 10 : thr.limit}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          if (Number.isFinite(raw)) {
                            updateThresholdLimit(thr.id, isPct ? raw / 100 : raw);
                          }
                        }}
                      />
                      <small>{isPct ? '%' : thr.unit}</small>
                    </span>
                  </td>
                  <td>
                    <NodeNumber nodeId={`thr.${thr.id}.value`} />
                  </td>
                  <td className="al-l">
                    {ok ? (
                      <span className="aop-badge" data-tone="good">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        Đạt ngưỡng
                      </span>
                    ) : (
                      <span className="aop-badge" data-tone="bad">
                        <AlertTriangle size={12} aria-hidden="true" />
                        Vi phạm ngưỡng
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <section
      className="aop-card"
      aria-label={
        standaloneSheet
          ? currentTab.title
          : 'Bảng số liệu kế hoạch năm 7 trang liên kết'
      }
    >
      <div className="aop-card-hd">
        {standaloneSheet ? (
          <div>
            <span className="aop-card-title">{currentTab.title}</span>
            <div style={{ fontSize: 11.8, color: 'var(--aop-muted)', marginTop: 2 }}>
              Bảng số liệu độc lập · Liên kết trực tiếp với toàn bộ các tài liệu còn lại
            </div>
          </div>
        ) : (
          <div className="aop-seg" role="tablist" aria-label="Chọn bảng số liệu">
            {SHEET_TABS.map((t) => (
              <button
                key={t.index}
                type="button"
                role="tab"
                aria-selected={viewSheet === t.index}
                className="aop-seg-btn"
                data-active={viewSheet === t.index ? 'true' : undefined}
                onClick={() => setActiveSheet(t.index)}
              >
                {t.short}
              </button>
            ))}
          </div>
        )}

        <div className="aop-bar-group">
          <button type="button" className="aop-btn" onClick={() => handleExport('tsv')}>
            <Download size={13} aria-hidden="true" />
            <span>Tải bảng dán Excel</span>
          </button>
          <button type="button" className="aop-btn" onClick={() => handleExport('csv')}>
            <Download size={13} aria-hidden="true" />
            <span>Tải file CSV</span>
          </button>
        </div>
      </div>

      <div className="aop-card-body">
        {!standaloneSheet && (
          <div style={{ fontSize: 13.5, fontWeight: 800 }}>{currentTab.title}</div>
        )}
        {viewSheet === 1 && renderSheet1()}
        {viewSheet === 2 && renderSheet2()}
        {viewSheet === 3 && renderSheet3()}
        {viewSheet === 4 && renderSheet4()}
        {viewSheet === 5 && renderSheet5()}
        {viewSheet === 6 && renderSheet6()}
        {viewSheet === 7 && renderSheet7()}
      </div>
    </section>
  );
}
