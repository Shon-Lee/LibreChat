import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { aop } from 'librechat-data-provider';
import type { RefObject } from 'react';
import type { PreviousVersionInfo } from './GraphProvider';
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

const defaultLocale =
  typeof navigator !== 'undefined'
    ? navigator.languages?.[0] || navigator.language || 'vi-VN'
    : 'vi-VN';
const numberFormat = new Intl.NumberFormat(defaultLocale, { maximumFractionDigits: 2 });

const formatFactValue = (entry: aop.FactEntry): string => {
  if (entry.value === null || entry.value === '') {
    return 'Chưa có trong tệp';
  }
  const text = typeof entry.value === 'number' ? numberFormat.format(entry.value) : entry.value;
  if (!entry.unit) {
    return text;
  }
  return entry.unit === '%' ? `${text}%` : `${text} ${entry.unit}`;
};

/** Unit shown next to each of the 8 fields; per-month amounts keep their "/tháng". */
export const fieldUnitLabel = (unit: string): string => (unit === 'tỷ' ? 'tỷ đồng' : unit);

export type CompanyReplacement = {
  currentName: string;
  incomingName: string;
  confirmedCount: number;
};

/**
 * Mirrors the provider's rule for when an import starts a new workspace instead of merging:
 * there is saved progress and the incoming data names a different company.
 */
export function describeCompanyReplacement(
  intake: aop.IntakeV2SessionState,
  currentName: string,
  parsed: ParsedOk,
): CompanyReplacement | null {
  const raw = parsed.extractedFacts.name?.value;
  const incomingName = typeof raw === 'string' ? raw.trim() : '';
  if (!incomingName || incomingName.toLowerCase() === currentName.trim().toLowerCase()) {
    return null;
  }
  const confirmedCount = aop.countConfirmedArtifacts(intake.artifacts);
  const hasProgress =
    intake.isUserSaved ||
    intake.stage === 'studio' ||
    intake.stage === 'returning' ||
    confirmedCount > 0;
  if (!hasProgress) {
    return null;
  }
  return { currentName: currentName.trim(), incomingName, confirmedCount };
}

const replacementLossText = ({ currentName, confirmedCount }: CompanyReplacement): string =>
  confirmedCount > 0
    ? `Nếu thay, ${confirmedCount} tài liệu đã chốt của ${currentName} sẽ rời khỏi màn hình và được cất lại trên máy này. Muốn lấy lại, mở lại hộp này và bấm “Lấy lại ${currentName}”.`
    : `Nếu thay, các con số đang có của ${currentName} sẽ được cất lại trên máy này. Muốn lấy lại, mở lại hộp này và bấm “Lấy lại ${currentName}”. Hiện chưa có tài liệu nào được chốt.`;

export const previousVersionText = (prev: PreviousVersionInfo): string => {
  const docs =
    prev.confirmedDocs > 0
      ? `, có ${prev.confirmedDocs} tài liệu đã chốt`
      : ', chưa có tài liệu nào chốt';
  return `Bản trước của ${prev.companyName} đang được cất trên máy này từ ngày ${aop.fmtDateVN(prev.archivedAt)}${docs}.`;
};

export default function DataIntakeModal() {
  const {
    company,
    intakeV2,
    intakeOpen,
    setIntakeOpen,
    previousVersion,
    restorePreviousVersion,
    ingestParsedSpreadsheetToStudio,
  } = useAopGraph();

  if (!intakeOpen) {
    return null;
  }
  return (
    <BooksDialog
      companyId={company.id}
      companyName={company.name}
      intake={intakeV2}
      previousVersion={previousVersion}
      onRestore={() => {
        if (restorePreviousVersion()) {
          setIntakeOpen(false);
        }
      }}
      onClose={() => setIntakeOpen(false)}
      onCommit={(fileName, parsed, replaceCompany) =>
        ingestParsedSpreadsheetToStudio(fileName, parsed, { replaceCompany })
      }
    />
  );
}

type CommitResult = { ok: true } | { ok: false; error: string };

type Pending = {
  fileName: string;
  parsed: ParsedOk;
  replacement: CompanyReplacement;
  previewing: boolean;
  sourceTab: 'file' | 'eight';
};

function BooksDialog({
  companyId,
  companyName,
  intake,
  previousVersion,
  onRestore,
  onClose,
  onCommit,
}: {
  companyId: string;
  companyName: string;
  intake: aop.IntakeV2SessionState;
  previousVersion: PreviousVersionInfo | null;
  onRestore: () => void;
  onClose: () => void;
  onCommit: (
    fileName: string,
    parsed: ParsedOk,
    replaceCompany: boolean,
  ) => CommitResult | Promise<CommitResult>;
}) {
  const units = { wcLabel: intake.profile.wcLabel, unitName: intake.profile.unitName };
  const [tab, setTab] = useState<'file' | 'eight'>('file');
  const [dragActive, setDragActive] = useState(false);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<Picked>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [eightError, setEightError] = useState<string | null>(null);
  const initialDrafts = useMemo(() => {
    const out = {} as Record<aop.FactKey, string>;
    for (const key of aop.QUESTION_ORDER) {
      out[key] = formatDraft(intake.facts[key].value);
    }
    return out;
    // Captured once per opening: the draft baseline must not move while the dialog is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [drafts, setDrafts] = useState<Record<aop.FactKey, string>>(initialDrafts);
  const [pending, setPending] = useState<Pending | null>(null);
  const [askDiscard, setAskDiscard] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  const draftDirty = aop.QUESTION_ORDER.some((key) => drafts[key] !== initialDrafts[key]);

  /** Every close path goes through here so a half-typed 8-field draft is never dropped silently. */
  const requestClose = () => {
    if (pending) {
      setPending(null);
      return;
    }
    if (askDiscard) {
      setAskDiscard(false);
      return;
    }
    if (draftDirty) {
      setTab('eight');
      setAskDiscard(true);
      return;
    }
    onClose();
  };

  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) {
        return;
      }
      e.preventDefault();
      requestCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const confirmOpen = pending !== null || askDiscard;
  useEffect(() => {
    if (confirmOpen) {
      keepRef.current?.focus();
    }
  }, [confirmOpen, pending?.previewing]);

  const [submitting, setSubmitting] = useState(false);

  const runCommit = (
    fileName: string,
    parsed: ParsedOk,
    replaceCompany: boolean,
    sourceTab: 'file' | 'eight',
  ) => {
    const finish = (res: CommitResult) => {
      if (!res.ok) {
        if (sourceTab === 'eight') {
          setEightError(res.error);
        } else {
          setFileError(res.error);
        }
        return;
      }
      onClose();
    };
    const maybePromise = onCommit(fileName, parsed, replaceCompany);
    if ('then' in maybePromise) {
      setSubmitting(true);
      void maybePromise.then(finish).finally(() => setSubmitting(false));
      return;
    }
    finish(maybePromise);
  };

  const commitOrConfirm = (fileName: string, parsed: ParsedOk, sourceTab: 'file' | 'eight') => {
    const replacement = describeCompanyReplacement(intake, companyName, parsed);
    if (replacement) {
      setPending({ fileName, parsed, replacement, previewing: false, sourceTab });
      return;
    }
    runCommit(fileName, parsed, false, sourceTab);
  };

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
    commitOrConfirm(picked.fileName, picked.parsed, 'file');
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
      setEightError(
        'Vui lòng điền đủ tên doanh nghiệp và các con số hợp lệ (từ 0 trở lên) cho cả 8 mục.',
      );
      return;
    }
    if (facts.revenue?.value === 0) {
      setEightError('Doanh thu năm trước cần lớn hơn 0 để dựng kế hoạch năm.');
      return;
    }
    facts.name = { ...intake.facts.name, value: name, source: EIGHT_SOURCE };
    setEightError(null);
    commitOrConfirm(
      '8 thông tin cơ bản',
      {
        ok: true,
        extractedFacts: facts,
        tabularRows: null,
        summaryNote: `Đã nhận đủ 8 thông tin cơ bản của ${name}.`,
      },
      'eight',
    );
  };

  const fieldLabel = (key: aop.FactKey, idx: number): string => {
    const entry = intake.facts[key];
    if (key === 'name') {
      return `${idx}. ${entry.label}`;
    }
    return `${idx}. ${entry.label} (${fieldUnitLabel(entry.unit)})`;
  };

  const pickedReplacement = picked
    ? describeCompanyReplacement(intake, companyName, picked.parsed)
    : null;

  return (
    <div className="ci-dialog-backdrop" onClick={requestClose}>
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
          <button type="button" className="ci-btn ci-btn-sm" onClick={requestClose}>
            Đóng
          </button>
        </div>

        <div className="ci-dialog-body">
          {pending ? (
            <ReplaceConfirm
              pending={pending}
              keepRef={keepRef}
              onKeep={() => setPending(null)}
              onPreview={() => setPending({ ...pending, previewing: true })}
              onReplace={() => {
                const current = pending;
                setPending(null);
                runCommit(current.fileName, current.parsed, true, current.sourceTab);
              }}
            />
          ) : askDiscard ? (
            <section
              className="ci-summary-panel"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="ci-discard-title"
              aria-describedby="ci-discard-desc"
            >
              <h3 id="ci-discard-title" className="ci-summary-title">
                Bỏ những gì vừa gõ ở mục 8 thông tin?
              </h3>
              <p id="ci-discard-desc" className="ci-summary-note">
                Anh/chị đã gõ dở vài ô ở tab "Điền 8 thông tin cơ bản". Nếu đóng bây giờ, các ô đó
                sẽ trở lại như lúc mở hộp thoại.
              </p>
              <div className="ci-dialog-foot">
                <button type="button" className="ci-btn" onClick={onClose}>
                  Bỏ bản nháp và đóng
                </button>
                <button
                  ref={keepRef}
                  type="button"
                  className="ci-btn ci-btn-primary"
                  onClick={() => setAskDiscard(false)}
                >
                  Tiếp tục điền
                </button>
              </div>
            </section>
          ) : (
            <>
              {previousVersion && (
                <div className="ci-alert" data-tone="good" role="note">
                  <span>{previousVersionText(previousVersion)}</span>{' '}
                  <button type="button" className="ci-btn ci-btn-sm" onClick={onRestore}>
                    Lấy lại {previousVersion.companyName}
                  </button>
                </div>
              )}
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
                <span className="ci-dialog-tabs-note">Lối tắt phụ · không cần qua hỏi đáp</span>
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
                      Đọc trực tiếp số liệu thực từ tệp Excel (.xlsx, .xls), sổ xuất MISA và bảng
                      CSV / TSV (với báo cáo PDF vui lòng xuất sang Excel hoặc CSV)
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="sr-only"
                      accept=".xlsx,.xls,.csv,.tsv,.txt"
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
                    {pickedReplacement && (
                      <div className="ci-alert" data-tone="warn">
                        Tệp này là số liệu của {pickedReplacement.incomingName}, khác với công ty
                        đang làm là {pickedReplacement.currentName}. Trước khi thay, hệ thống sẽ hỏi
                        lại.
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
                      Chỉ đọc cột mặt hàng, doanh thu, số lượng, giá bán và giá vốn; tự bỏ qua thông
                      tin cá nhân khách lẻ.
                    </p>
                    <div className="ci-dialog-foot-actions">
                      <button type="button" className="ci-btn" onClick={requestClose}>
                        Quay lại trò chuyện
                      </button>
                      <button
                        type="button"
                        className="ci-btn ci-btn-primary"
                        disabled={submitting}
                        onClick={submitFile}
                      >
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
                    <button type="button" className="ci-btn" onClick={requestClose}>
                      Quay lại trò chuyện
                    </button>
                    <button
                      type="button"
                      className="ci-btn ci-btn-primary"
                      disabled={submitting}
                      onClick={submitEight}
                    >
                      Tạo ngay bộ tài liệu điều hành
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ReplaceConfirm({
  pending,
  keepRef,
  onKeep,
  onPreview,
  onReplace,
}: {
  pending: Pending;
  keepRef: RefObject<HTMLButtonElement>;
  onKeep: () => void;
  onPreview: () => void;
  onReplace: () => void;
}) {
  const { replacement, parsed, fileName, previewing } = pending;
  const rows = aop.QUESTION_ORDER.map((key) => parsed.extractedFacts[key]).filter(
    (entry): entry is aop.FactEntry => Boolean(entry),
  );
  return (
    <section
      className="ci-summary-panel"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ci-replace-title"
      aria-describedby="ci-replace-desc"
    >
      <h3 id="ci-replace-title" className="ci-summary-title">
        Thay {replacement.currentName} bằng {replacement.incomingName}?
      </h3>
      <div id="ci-replace-desc" className="ci-alert" data-tone="warn">
        {fileName} là số liệu của {replacement.incomingName}, khác với công ty đang làm là{' '}
        {replacement.currentName}. {replacementLossText(replacement)}
      </div>
      {previewing && (
        <>
          <p className="ci-summary-note">
            Đang xem thử, chưa thay gì. Số liệu đọc được từ {fileName}:
          </p>
          <div
            className="ci-summary-grid"
            role="group"
            aria-label={`Số liệu xem thử của ${replacement.incomingName}`}
          >
            {rows.map((entry) => (
              <Fragment key={entry.label}>
                <span className="ci-summary-k">{entry.label}</span>
                <span className="ci-summary-v">{formatFactValue(entry)}</span>
              </Fragment>
            ))}
          </div>
          {parsed.tabularRows && parsed.tabularRows.length > 0 && (
            <p className="ci-summary-note">
              Kèm {parsed.tabularRows.length} dòng mặt hàng trong sổ.
            </p>
          )}
        </>
      )}
      <div className="ci-dialog-foot">
        {!previewing && (
          <button type="button" className="ci-btn" onClick={onPreview}>
            Chỉ xem thử, chưa thay
          </button>
        )}
        <button type="button" className="ci-btn" onClick={onReplace}>
          Thay bằng {replacement.incomingName}
        </button>
        <button ref={keepRef} type="button" className="ci-btn ci-btn-primary" onClick={onKeep}>
          Giữ {replacement.currentName}
        </button>
      </div>
    </section>
  );
}
