import { useMemo, useState } from 'react';
import { X, Upload, Check, AlertCircle } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import type { ArchetypeId } from './companyBridge';
import {
  ARCHETYPE_LABELS,
  applyTabularRows,
  parseDelimitedItems,
} from './companyBridge';
import { useAopGraph } from './GraphProvider';

export default function DataIntakeModal() {
  const {
    company,
    scenarioId,
    result,
    intakeOpen,
    setIntakeOpen,
    ingestEightNumbers,
    ingestTabularText,
    ingestWorkbookBase64,
    switchArchetypeStarter,
  } = useAopGraph();

  const [tab, setTab] = useState<'eight' | 'file'>('eight');
  const [archetype, setArchetype] = useState<ArchetypeId>(company.archetype);
  const [name, setName] = useState(company.name);
  const [revTy, setRevTy] = useState('80');
  const [gmPct, setGmPct] = useState('28');
  const [fixedTy, setFixedTy] = useState('1.1');
  const [cashTy, setCashTy] = useState('14');
  const [wcTy, setWcTy] = useState('9');
  const [headcount, setHeadcount] = useState('45');
  const [volume, setVolume] = useState('12000');

  const [fileName, setFileName] = useState('danh-muc-nhap.csv');
  const [rawCsv, setRawCsv] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const parsedPreview = useMemo(() => {
    if (!rawCsv.trim()) {
      return null;
    }
    const parsed = parseDelimitedItems(rawCsv);
    if (!parsed.ok) {
      return parsed;
    }
    const previewCompany = applyTabularRows(company, parsed.rows);
    const previewEval = aop.evaluateCompany(previewCompany, { scenarioId });
    return {
      ok: true as const,
      rows: parsed.rows,
      revBefore: result.get('pl.revenue'),
      revAfter: previewEval.get('pl.revenue'),
      netBefore: result.get('pl.net'),
      netAfter: previewEval.get('pl.net'),
      runBefore: result.get('cash.minRunwayMonths'),
      runAfter: previewEval.get('cash.minRunwayMonths'),
    };
  }, [rawCsv, company, scenarioId, result]);

  if (!intakeOpen) {
    return null;
  }

  const meta = ARCHETYPE_LABELS[archetype];
  const vocab = aop.getAdapter(archetype).vocabulary;

  const handleCommitEight = () => {
    const rev = Number(revTy) * 1e9;
    const gm = Number(gmPct) / 100;
    const fixed = Number(fixedTy) * 1e9;
    const cash = Number(cashTy) * 1e9;
    const wc = Number(wcTy) * 1e9;
    const heads = Math.max(1, Math.round(Number(headcount)));
    const vol = Math.max(1, Math.round(Number(volume)));
    if ([rev, gm, fixed, cash, wc].some((v) => !Number.isFinite(v) || v < 0) || rev <= 0) {
      setSubmitError('Vui lòng nhập các con số dương hợp lệ cho doanh thu và chi phí.');
      return;
    }
    setSubmitError(null);
    ingestEightNumbers({
      name: name.trim() || company.name,
      archetype,
      revenueLastYear: Math.round(rev),
      grossMarginRatio: gm,
      monthlyFixedCost: Math.round(fixed),
      cashOnHand: Math.round(cash),
      workingCapitalBalance: Math.round(wc),
      headcount: heads,
      annualVolume: vol,
    });
    setIntakeOpen(false);
  };

  const handleCommitFile = () => {
    const res = ingestTabularText(fileName, rawCsv);
    if (!res.ok) {
      setSubmitError(res.error);
      return;
    }
    setSubmitError(null);
    setRawCsv('');
    setIntakeOpen(false);
  };

  return (
    <div
      className="aop-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Khởi tạo 5 phút và nạp dữ liệu"
      onClick={() => setIntakeOpen(false)}
    >
      <div className="aop-modal" onClick={(e) => e.stopPropagation()}>
        <div className="aop-card-hd">
          <div>
            <div className="aop-card-title">Chọn mô hình kinh doanh và nhập số liệu (5 phút)</div>
            <small style={{ color: 'var(--aop-muted)' }}>
              Chọn mô hình gần nhất với doanh nghiệp của anh/chị, sau đó nhập thông tin cơ bản hoặc tải file sổ sách lên
            </small>
          </div>
          <button
            type="button"
            className="aop-btn"
            onClick={() => setIntakeOpen(false)}
            aria-label="Đóng cửa sổ nạp dữ liệu"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="aop-card-body" style={{ overflowY: 'auto' }}>
          <div>
            <strong style={{ fontSize: 12 }}>Bước 1. Doanh nghiệp của anh/chị hoạt động theo kiểu nào?</strong>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                gap: 8,
                marginTop: 8,
              }}
            >
              {aop.ARCHETYPES.map((id) => {
                const item = ARCHETYPE_LABELS[id];
                const active = archetype === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className="aop-kpi"
                    style={{
                      padding: '9px 10px',
                      borderColor: active ? 'var(--aop-brand)' : undefined,
                      background: active ? 'var(--aop-brand-soft)' : undefined,
                    }}
                    aria-pressed={active}
                    onClick={() => setArchetype(id)}
                  >
                    <strong style={{ fontSize: 12 }}>{item.title}</strong>
                    <span style={{ fontSize: 11, color: 'var(--aop-muted)' }}>{item.subtitle}</span>
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="aop-btn"
                onClick={() => {
                  switchArchetypeStarter(archetype);
                  setIntakeOpen(false);
                }}
              >
                Mở ngay dữ liệu mẫu: {meta.title}
              </button>
            </div>
          </div>

          <div className="aop-seg" role="tablist" aria-label="Phương thức đưa số liệu vào">
            <button
              type="button"
              className="aop-seg-btn"
              data-active={tab === 'eight' ? 'true' : undefined}
              onClick={() => {
                setTab('eight');
                setSubmitError(null);
              }}
            >
              Nhập thông tin cơ bản
            </button>
            <button
              type="button"
              className="aop-seg-btn"
              data-active={tab === 'file' ? 'true' : undefined}
              onClick={() => {
                setTab('file');
                setSubmitError(null);
              }}
            >
              Tải file Excel, CSV hoặc sổ MISA
            </button>
          </div>

          {submitError && (
            <div
              role="alert"
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                background: 'var(--aop-bad-soft)',
                border: '1px solid var(--aop-bad-bd)',
                color: 'var(--aop-bad)',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertCircle size={14} aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {tab === 'eight' ? (
            <div className="aop-grid-2">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>1. Tên doanh nghiệp</span>
                <input
                  type="text"
                  className="aop-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>2. Doanh thu năm trước (tỷ đồng)</span>
                <input
                  type="number"
                  step="0.1"
                  className="aop-input"
                  value={revTy}
                  onChange={(e) => setRevTy(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>3. Tỷ lệ lãi sau khi trừ giá vốn (%)</span>
                <input
                  type="number"
                  step="0.5"
                  className="aop-input"
                  value={gmPct}
                  onChange={(e) => setGmPct(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>4. Chi phí cố định mỗi tháng (tỷ đồng)</span>
                <input
                  type="number"
                  step="0.05"
                  className="aop-input"
                  value={fixedTy}
                  onChange={(e) => setFixedTy(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>5. Tiền mặt hiện có trong két (tỷ đồng)</span>
                <input
                  type="number"
                  step="0.1"
                  className="aop-input"
                  value={cashTy}
                  onChange={(e) => setCashTy(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>6. {meta.wcLabel.replace('(đồng)', '(tỷ đồng)')}</span>
                <input
                  type="number"
                  step="0.1"
                  className="aop-input"
                  value={wcTy}
                  onChange={(e) => setWcTy(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>7. Tổng nhân sự hiện tại (người)</span>
                <input
                  type="number"
                  className="aop-input"
                  value={headcount}
                  onChange={(e) => setHeadcount(e.target.value)}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                <span>8. Sản lượng năm trước ({vocab.outputUnit})</span>
                <input
                  type="number"
                  className="aop-input"
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                />
              </label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="aop-btn" onClick={() => setIntakeOpen(false)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="aop-btn"
                  data-variant="primary"
                  onClick={handleCommitEight}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>Tạo ngay bộ kế hoạch năm</span>
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  aria-label="Chọn tệp Excel, CSV, TSV hoặc xuất MISA"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) {
                      return;
                    }
                    setFileName(file.name);
                    if (/\.(xlsx|xls)$/i.test(file.name)) {
                      const reader = new FileReader();
                      reader.onload = async () => {
                        const buf = reader.result;
                        if (!(buf instanceof ArrayBuffer)) {
                          return;
                        }
                        const bytes = new Uint8Array(buf);
                        let bin = '';
                        for (let i = 0; i < bytes.length; i++) {
                          bin += String.fromCharCode(bytes[i]);
                        }
                        const res = await ingestWorkbookBase64(file.name, btoa(bin));
                        if (!res.ok) {
                          setSubmitError(res.error);
                        } else {
                          setSubmitError(null);
                          setIntakeOpen(false);
                        }
                      };
                      reader.readAsArrayBuffer(file);
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      setRawCsv(typeof reader.result === 'string' ? reader.result : '');
                      setSubmitError(null);
                    };
                    reader.readAsText(file);
                  }}
                />
                <small style={{ color: 'var(--aop-muted)' }}>
                  Nhận trực tiếp file Excel (.xlsx), file xuất từ phần mềm kế toán MISA hoặc bảng CSV thông thường
                </small>
              </div>

              <textarea
                className="aop-input"
                rows={5}
                aria-label="Nội dung bảng CSV hoặc TSV"
                placeholder={'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm\nGói tiêu chuẩn,1200,1500,12000000,7800000,Nhóm chủ lực'}
                value={rawCsv}
                onChange={(e) => {
                  setRawCsv(e.target.value);
                  setSubmitError(null);
                }}
              />

              {parsedPreview && !parsedPreview.ok && (
                <div
                  role="alert"
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'var(--aop-bad-soft)',
                    border: '1px solid var(--aop-bad-bd)',
                    color: 'var(--aop-bad)',
                    fontSize: 12,
                  }}
                >
                  Lỗi định dạng tệp: {parsedPreview.error} Hệ thống giữ nguyên dữ liệu hiện tại, không nạp dở.
                </div>
              )}

              {parsedPreview && parsedPreview.ok && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--aop-good-soft)',
                    border: '1px solid var(--aop-good-bd)',
                    fontSize: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <strong>
                    Hợp lệ {parsedPreview.rows.length} dòng mặt hàng. Xem trước 3 thay đổi lớn nhất trước khi ghi:
                  </strong>
                  <span>
                    1. Doanh thu: {aop.fmtMoney(parsedPreview.revBefore)} -&gt;{' '}
                    {aop.fmtMoney(parsedPreview.revAfter)}
                  </span>
                  <span>
                    2. Lãi ròng: {aop.fmtMoney(parsedPreview.netBefore)} -&gt;{' '}
                    {aop.fmtMoney(parsedPreview.netAfter)}
                  </span>
                  <span>
                    3. Tiền đủ chi thấp nhất: {aop.fmtMonths(parsedPreview.runBefore)} -&gt;{' '}
                    {aop.fmtMonths(parsedPreview.runAfter)}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="aop-btn" onClick={() => setIntakeOpen(false)}>
                  Hủy
                </button>
                <button
                  type="button"
                  className="aop-btn"
                  data-variant="primary"
                  onClick={handleCommitFile}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>Xác nhận nạp lô dữ liệu</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
