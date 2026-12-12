import { useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { aop } from 'librechat-data-provider';
import { Paperclip, ArrowRight, FileSpreadsheet, Info, X } from 'lucide-react';
import type { AttachedIntakeFilePayload } from '../aop';
import type { SampleKey } from '../plan2';
import { SAMPLES, finishedUi, initialUi, sampleFlowAtom, sampleOfSite } from '../plan2';
import { clearResearch, startResearch, useResearchRecord } from '../research/store';
import ResearchProgress from '../research/Progress';
import { BrandButton, isComposing } from './parts';
import { useResetGuard } from './ResetGuard';
import { ReadingProgress } from './Website';
import { viewOf } from '../research/hooks';
import { readIntakeFile } from './files';
import { useAopGraph } from '../aop';

const SAMPLE_STORY =
  'Chuỗi cửa hàng gia dụng Minh Tâm ở TP.HCM, 18 nhân viên, doanh thu năm ngoái 14 tỷ';

/** The link and host a typed site will be read from, or null for a story or a built-in sample site. */
function websiteOf(text: string): { url: string; host: string } | null {
  const { url } = aop.splitIntakeInput(text);
  const host = url ? aop.extractUrlHostname(url) : null;
  return url && host && !aop.DEMO_WEBSITE_PROFILES[host] ? { url, host } : null;
}

/** Screen 01: one composer for a website, a file or a few sentences about the company. */
export default function Start() {
  const {
    company,
    intakeV2,
    setIntakeOpen,
    startNewIntakeReset,
    submitFrontDoorInput,
    openReturningHome,
    previousVersion,
    hostCompanyId,
  } = useAopGraph();
  const researchRec = useResearchRecord(hostCompanyId);
  const setSampleFlow = useSetAtom(sampleFlowAtom);
  const reset = useResetGuard({ companyName: company.name, intakeV2, previousVersion });

  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attached, setAttached] = useState<AttachedIntakeFilePayload | null>(null);
  /** The site being read while the server works, for the step-by-step progress. */
  const [readingHost, setReadingHost] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const doneCount = aop.countConfirmedArtifacts(intakeV2.artifacts);
  const hasSaved = intakeV2.isUserSaved || doneCount > 0;
  const savedLabel = hasSaved
    ? `Tài liệu đã chốt (${doneCount}/${aop.TOTAL_ARTIFACTS})`
    : `Xem mẫu đã hoàn tất (${aop.TOTAL_ARTIFACTS}/${aop.TOTAL_ARTIFACTS})`;

  const takeFile = async (file: File) => {
    setError(null);
    const parsed = await readIntakeFile(file, company.id, intakeV2.profile);
    if (!parsed.ok) {
      setAttached(null);
      setError(parsed.error);
      return;
    }
    setAttached({
      name: file.name,
      extractedFacts: parsed.extractedFacts,
      tabularRows: parsed.tabularRows,
      summaryNote: parsed.summaryNote,
    });
  };

  /** The two sample companies open the version 2 plan screens from a fixture, with no server call. */
  const openSample = (key: SampleKey) => {
    setDraft('');
    setError(null);
    setSampleFlow({ key, ui: initialUi(2) });
  };

  const submit = async (overrideText?: string) => {
    const text = overrideText ?? draft;
    setBusy(true);
    setError(null);
    const site = websiteOf(text);
    setReadingHost(site?.host ?? null);
    const wasDraft = aop.isZeroCompanyDraftId(hostCompanyId);
    // The research runs beside the site read; on a zero-company account it starts once the company record exists.
    if (site && !wasDraft) {
      startResearch(hostCompanyId, site.url, site.host);
    } else if (!wasDraft && (text.trim() || attached)) {
      clearResearch(hostCompanyId);
    }
    const out = await submitFrontDoorInput(text, overrideText !== undefined ? null : attached);
    setBusy(false);
    setReadingHost(null);
    if (!out.ok) {
      setError(out.error);
      return;
    }
    if (wasDraft && !aop.isZeroCompanyDraftId(out.companyId)) {
      if (site) {
        startResearch(out.companyId, site.url, site.host);
      } else {
        clearResearch(out.companyId);
      }
    }
    setDraft('');
    setAttached(null);
  };

  /** A new input replaces the current company, so ask first when there is work on screen. */
  const send = (overrideText?: string) => {
    const text = overrideText ?? draft;
    const sample = overrideText === undefined && attached != null ? null : sampleOfSite(text);
    if (sample) {
      openSample(sample);
      return;
    }
    const hasInput = text.trim() !== '' || (overrideText === undefined && attached != null);
    if (!hasInput) {
      void submit(overrideText);
      return;
    }
    reset.guard(() => void submit(overrideText));
  };

  return (
    <div className="ci-root" data-intake-stage="start">
      <header className="ci-topbar" data-bordered="false">
        <BrandButton onClick={() => reset.guard(startNewIntakeReset)} />
        <div className="ci-topbar-right">
          <button
            type="button"
            className="ci-ghost-link"
            onClick={() =>
              hasSaved
                ? openReturningHome(false)
                : setSampleFlow({ key: 'a', ui: finishedUi(SAMPLES.a) })
            }
          >
            {savedLabel}
          </button>
        </div>
      </header>

      <main className="ci-start-stage">
        <div className="ci-start-center">
          <div className="ci-start-heading">
            <h1>Bắt đầu kế hoạch năm bằng một cuộc trò chuyện</h1>
            <p>
              Quân sư tự đọc thông tin công khai, hỏi nốt vài con số còn thiếu rồi lần lượt dựng
              từng bảng điều hành và kế hoạch năm cùng anh/chị.
            </p>
          </div>

          <form
            className="ci-composer-card"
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
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label htmlFor="ci-frontdoor-input" className="sr-only">
              Dán website, gửi file, hoặc kể về công ty anh/chị
            </label>
            <textarea
              id="ci-frontdoor-input"
              className="ci-composer-textarea"
              spellCheck={false}
              placeholder="Dán website, gửi file, hoặc kể về công ty anh/chị..."
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !isComposing(e)) {
                  e.preventDefault();
                  send();
                }
              }}
            />

            {attached && (
              <div className="ci-attached-pill">
                <FileSpreadsheet size={14} aria-hidden="true" />
                <span>
                  <strong>{attached.name}</strong> · {attached.summaryNote}
                </span>
                <button
                  type="button"
                  className="ci-icon-btn"
                  aria-label="Gỡ tệp đính kèm"
                  onClick={() => setAttached(null)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            )}

            {busy && readingHost && <ReadingProgress host={readingHost} />}
            {busy && readingHost && researchRec?.host === readingHost && (
              <ResearchProgress view={viewOf(hostCompanyId, researchRec)} />
            )}

            {error && (
              <div className="ci-alert" role="alert">
                {error}
              </div>
            )}

            <div className="ci-composer-tools">
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                accept=".xlsx,.xls,.csv,.tsv,.txt,.pdf"
                aria-label="Đính kèm tệp Excel, CSV, TSV hoặc sổ MISA"
                tabIndex={-1}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void takeFile(file);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="ci-btn ci-btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={13} aria-hidden="true" />
                <span>Gửi file Excel (.xlsx), CSV hoặc sổ MISA</span>
              </button>
              <span className="ci-composer-hint">Thả tệp vào ô (với PDF hãy gõ số chính)</span>
              <div className="ci-composer-actions">
                <button type="submit" className="ci-btn ci-btn-primary" disabled={busy}>
                  <span>{busy ? 'Đang đọc...' : 'Bắt đầu cùng quân sư'}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>

          <p className="ci-start-note">
            <Info size={15} aria-hidden="true" />
            <span>
              Quân sư đọc website và khảo sát ngành trước, rồi chỉ hỏi những gì chỉ anh/chị biết,
              thường khoảng 5 câu.
            </span>
          </p>

          <div className="ci-example-row">
            <span>Thử ví dụ mẫu:</span>
            <button
              type="button"
              className="ci-text-link"
              data-sample="a"
              onClick={() => openSample('a')}
            >
              {SAMPLES.a.company.site}
            </button>
            <span className="ci-example-sep" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              className="ci-text-link"
              data-sample="b"
              onClick={() => openSample('b')}
            >
              {SAMPLES.b.company.site}
            </button>
            <span className="ci-example-sep" aria-hidden="true">
              ·
            </span>
            <button type="button" className="ci-text-link" onClick={() => send(SAMPLE_STORY)}>
              lời kể mẫu
            </button>
          </div>
          <button
            type="button"
            className="ci-text-link ci-books-link"
            onClick={() => setIntakeOpen(true)}
          >
            Đã có sẵn sổ sách? Điền thông tin gốc hoặc tải sổ MISA
          </button>
        </div>
      </main>
      {reset.dialog}
    </div>
  );
}
