import { flagIdx, scenSuffix, skipped, thSafe, usesEstimates } from './model';
import { DOCS, SCEN } from './labels';
import { usePlan2 } from './context';

/** Title, status, version and the scenario switch above the document. */
export function DocHead() {
  const { plan, ui, act, host } = usePlan2();
  const { site, questions } = plan.company;
  const sync = 'Mọi thay đổi tự động đồng bộ qua cả 11 tài liệu';
  let title = DOCS[3].full;
  let status: { tone: 'info' | 'warn' | 'ok'; text: string };
  let meta: string;
  if (ui.step === 2) {
    status = { tone: 'info', text: 'Đang tìm hiểu' };
    meta = `Quân sư đang đọc ${site} và khảo sát ngành · số tìm thấy hiện ngay vào bảng`;
  } else if (ui.step === 3) {
    status = { tone: 'warn', text: 'Chờ anh/chị xác nhận' };
    meta = `Em điền từ ${site} và khảo sát ngành · ${sync}`;
  } else if (ui.step === 4) {
    status = { tone: 'ok', text: 'Đã xác nhận bảng' };
    const left =
      ui.q < questions.length
        ? `Còn ${questions.length - ui.q} câu và 1 ngưỡng`
        : 'Còn 1 ngưỡng tiền';
    meta = `${left} ở khung trò chuyện · ${sync}`;
  } else {
    title = DOCS[ui.doc].full;
    const estimating = usesEstimates(plan, ui) || skipped(plan, ui).length > 0;
    const { failures } = plan.checks;
    if (plan.checks.draft) {
      status = { tone: 'warn', text: `Bản nháp · ${failures.length} điểm chưa đạt` };
    } else if (estimating) {
      status = { tone: 'warn', text: 'Đang dùng số ước' };
    } else {
      status = {
        tone: 'ok',
        text: host.draftDate ? `Đủ số · bản nháp ${host.draftDate}` : 'Đủ số · bản nháp',
      };
    }
    meta = [
      host.dataAsOf ? `Số liệu đến ${host.dataAsOf}` : '',
      `5 ngưỡng: ${thSafe(plan, ui)}/5 an toàn${scenSuffix(ui)}`,
      sync,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const versions = ui.step >= 5 ? (host.versions ?? []) : [];
  return (
    <header className="p2-doc-h">
      <div className="p2-doc-t">
        <h1>{title}</h1>
        <span className={`p2-st ${status.tone}`}>{status.text}</span>
        {versions.length > 1 && (
          <select
            className="p2-ver"
            aria-label="Chọn bản"
            value={versions[0].id}
            onChange={(e) => host.onVersion?.(e.target.value)}
          >
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="p2-meta">{meta}</div>
      {ui.step >= 5 && (
        <div className="p2-seg" role="tablist" aria-label="Kịch bản">
          {SCEN.map((s, k) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={ui.scen === k}
              className={ui.scen === k ? 'on' : undefined}
              onClick={() => act.set({ scen: k as 0 | 1 | 2 })}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}

/** The confirm bar under the sheet while the owner checks it. */
export function DocFoot() {
  const { plan, ui, act } = usePlan2();
  const { numbers } = plan.company;
  const fi = flagIdx(plan);
  return (
    <div className="p2-doc-foot">
      <div className="grow">
        Đã xác nhận{' '}
        <b>
          {ui.ok.length}/{numbers.length}
        </b>{' '}
        dòng{fi >= 0 && !ui.ok.includes(fi) ? ' · 1 dòng cần xem kỹ' : ''} · cả bảng tính là 1 lần
        trả lời
      </div>
      <button type="button" className="p2-btn pill" onClick={() => act.confirmSheet('later')}>
        Để sau, tạm dùng số ước
      </button>
      <button type="button" className="p2-btn pri" onClick={() => act.confirmSheet('all')}>
        Xác nhận cả bảng
      </button>
    </div>
  );
}
