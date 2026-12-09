import { useEffect, useRef, useState } from 'react';
import { aop } from 'librechat-data-provider';
import { readIntakeFile, readSampleMisaBook } from '../intake/files';
import { useAopGraph } from './GraphProvider';
import '../intake/intake.css';

type ParsedOk = Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }>;
type Picked = { fileName: string; parsed: ParsedOk } | null;

const EIGHT_SOURCE = 'Điền từ sổ sách';

const formatDraft = (value: number | string | null): string => {
  if (value === null || value === '') {
    return '';
  }
  return typeof value === 'number' ? String(value).replace('.', ',') : value;
};

export default function DataIntakeModal() {
  const { company, intakeV2, intakeOpen, setIntakeOpen, ingestParsedSpreadsheetToStudio } =
    useAopGraph();

  if (!intakeOpen) {
    return null;
  }
  return (
    <BooksDialog
      companyId={company.id}
      intake={intakeV2}
      onClose={() => setIntakeOpen(false)}
      onCommit={(fileName, parsed) => {
        ingestParsedSpreadsheetToStudio(fileName, parsed);
        setIntakeOpen(false);
      }}
    />
  );
}

function BooksDialog({
  companyId,
  intake,
  onClose,
  onCommit,
}: {
  companyId: string;
  intake: aop.IntakeV2SessionState;
  onClose: () => void;
  onCommit: (fileName: string, parsed: ParsedOk) => void;
}) {
  const units = { wcLabel: intake.profile.wcLabel, unitName: intake.profile.unitName };
  const [tab, setTab] = useState<'file' | 'eight'>('file');
  const [dragActive, setDragActive] = useState(false);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<Picked>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [eightError, setEightError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<aop.FactKey, string>>(() => {
    const out = {} as Record<aop.FactKey, string>;
    for (const key of aop.QUESTION_ORDER) {
      out[key] = formatDraft(intake.facts[key].value);
    }
    return out;
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const takeFile = async (file: File) => {
    setReading(true);
    setFileError(null);
    const parsed = await readIntakeFile(file, companyId, units);
    setReading(false);
    if (!parsed.ok) {
      setPicked(null);
      setFileError(parsed.error);
      return;
    }
    setPicked({ fileName: file.name, parsed });
  };

  const takeSample = () => {
    const parsed = readSampleMisaBook(units);
    if (!parsed.ok) {
      setPicked(null);
      setFileError(parsed.error);
      return;
    }
    setFileError(null);
    setPicked({ fileName: aop.SAMPLE_MISA_FILE_NAME, parsed });
  };

  const submitFile = () => {
    if (!picked) {
      setFileError(
        'Chưa có tệp nào được chọn. Hãy thả tệp Excel/CSV vào khung trên, bấm "Chọn tệp trên máy..." hoặc bấm "Dùng thử tệp mẫu".',
      );
      return;
    }
    onCommit(picked.fileName, picked.parsed);
  };

  const submitEight = () => {
    const name = drafts.name.trim();
    const facts: Partial<Record<aop.FactKey, aop.FactEntry>> = {};
    for (const key of aop.QUESTION_ORDER) {
      if (key === 'name') {
        continue;
      }
      const parsed = aop.parseVietnameseNumber(drafts[key]);
      if (parsed === null) {
        setEightError(
          'Vui lòng điền đủ tên doanh nghiệp và các con số hợp lệ (từ 0 trở lên) cho cả 8 mục.',
        );
        return;
      }
      facts[key] = {
        ...intake.facts[key],
        value: key === 'staff' ? Math.round(parsed) : parsed,
        source: EIGHT_SOURCE,
      };
    }
    if (!name) {
      setEightError('Vui lòng điền đủ tên doanh nghiệp và các con số hợp lệ (từ 0 trở lên) cho cả 8 mục.');
      return;
    }
    if (facts.revenue?.value === 0) {
      setEightError('Doanh thu năm trước cần lớn hơn 0 để dựng kế hoạch năm.');
      return;
    }
    facts.name = { ...intake.facts.name, value: name, source: EIGHT_SOURCE };
    setEightError(null);
    onCommit('8 thông tin cơ bản', {
      ok: true,
      extractedFacts: facts,
      tabularRows: null,
      summaryNote: `Đã nhận đủ 8 thông tin cơ bản của ${name}.`,
    });
  };

  const fieldLabel = (key: aop.FactKey, idx: number): string => {
    const entry = intake.facts[key];
    if (key === 'name') {
      return `${idx}. ${entry.label}`;
    }
    const unit =
      entry.unit === 'tỷ' || entry.unit === 'tỷ/tháng'
        ? 'tỷ đồng'
        : entry.unit;
    return `${idx}. ${entry.label} (${unit})`;
  };

  return (
    <div className="ci-dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="ci-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ci-books-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ci-dialog-head">
          <div>
            <h2 id="ci-books-title">Nhập nhanh từ sổ sách có sẵn</h2>
            <p>
              Dành cho anh/chị đã có sẵn tệp Excel (.xlsx, .xls), bảng CSV / TSV, sổ xuất MISA hoặc
              muốn điền thẳng 8 thông tin cơ bản
            </p>
          </div>
          <button type="button" className="ci-btn ci-btn-sm" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="ci-dialog-body">
          <div className="ci-dialog-tabs-row">
            <div className="ci-seg" role="tablist" aria-label="Chọn cách nhập từ sổ sách">
              <button
                type="button"
                role="tab"
                className="ci-seg-btn"
                aria-selected={tab === 'file'}
                aria-pressed={tab === 'file'}
                onClick={() => setTab('file')}
              >
                Tải file Excel, CSV hoặc sổ MISA
              </button>
              <button
                type="button"
                role="tab"
                className="ci-seg-btn"
                aria-selected={tab === 'eight'}
                aria-pressed={tab === 'eight'}
                onClick={() => setTab('eight')}
              >
                Điền 8 thông tin cơ bản
              </button>
            </div>
            <span className="ci-pill">Lối tắt phụ · không cần qua hỏi đáp</span>
          </div>

          {tab === 'file' ? (
            <>
              <div
                className="ci-drop-zone"
                data-drag={dragActive ? 'true' : 'false'}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) {
                    void takeFile(file);
                  }
                }}
              >
                <strong>
                  Thả tệp Excel (.xlsx, .xls), CSV hoặc sổ xuất MISA vào đây, hoặc bấm chọn tệp
                </strong>
                <p>
                  Đọc trực tiếp số liệu thực từ tệp Excel (.xlsx, .xls), sổ xuất MISA và bảng CSV / TSV
                  (với báo cáo PDF vui lòng xuất sang Excel hoặc CSV)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="sr-only"
                  accept=".xlsx,.xls,.csv,.tsv,.txt,.pdf"
                  aria-label="Chọn tệp Excel, CSV, TSV hoặc sổ xuất MISA"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void takeFile(file);
                    }
                    e.target.value = '';
                  }}
                />
                <div className="ci-drop-actions">
                  <button
                    type="button"
                    className="ci-btn ci-btn-sm"
                    disabled={reading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {reading ? 'Đang đọc tệp...' : 'Chọn tệp trên máy...'}
                  </button>
                  <button type="button" className="ci-btn ci-btn-sm" onClick={takeSample}>
                    Dùng thử tệp mẫu: {aop.SAMPLE_MISA_FILE_NAME}
                  </button>
                </div>
                {picked && (
                  <div className="ci-alert" data-tone="good" role="status">
                    Đã chọn {picked.fileName}: {picked.parsed.summaryNote}
                  </div>
                )}
                {fileError && (
                  <div className="ci-alert" role="alert">
                    {fileError}
                  </div>
                )}
              </div>
              <div className="ci-dialog-foot" data-split="true">
                <p className="ci-dialog-note">
                  Chỉ đọc cột mặt hàng, doanh thu, số lượng, giá bán và giá vốn; tự bỏ qua thông tin
                  cá nhân khách lẻ.
                </p>
                <div className="ci-dialog-foot-actions">
                  <button type="button" className="ci-btn" onClick={onClose}>
                    Quay lại trò chuyện
                  </button>
                  <button type="button" className="ci-btn ci-btn-primary" onClick={submitFile}>
                    Đọc sổ và mở tài liệu
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              {eightError && (
                <div className="ci-alert" role="alert">
                  {eightError}
                </div>
              )}
              <div className="ci-fields-grid">
                {aop.QUESTION_ORDER.map((key, idx) => (
                  <label key={key} className="ci-field">
                    <span>{fieldLabel(key, idx + 1)}</span>
                    <input
                      type="text"
                      inputMode={key === 'name' ? 'text' : 'decimal'}
                      className={key === 'name' ? 'ci-input' : 'ci-input ci-num'}
                      value={drafts[key]}
                      onChange={(e) => {
                        const next = e.target.value;
                        setDrafts((prev) => ({ ...prev, [key]: next }));
                        setEightError(null);
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className="ci-dialog-foot">
                <button type="button" className="ci-btn" onClick={onClose}>
                  Quay lại trò chuyện
                </button>
                <button type="button" className="ci-btn ci-btn-primary" onClick={submitEight}>
                  Tạo ngay bộ tài liệu điều hành
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
