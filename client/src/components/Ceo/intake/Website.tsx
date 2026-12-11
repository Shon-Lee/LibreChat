import { useEffect, useState } from 'react';
import {
  RULES_MODEL,
  readByModel,
  quickReadWhy,
  revenueLead,
  pagesReadText,
  readingSteps,
  pagesReadTitle,
  readingStepIndex,
} from '../aop/ai';
import { AdvisorLabel } from './parts';
import { useAopGraph } from '../aop';
import { FactAsk } from './FactAsk';

/**
 * Shown while the server reads a website: the step it is on (home page, about page, product page,
 * understanding) and the seconds waited, instead of a bare spinner. The server is one request, so
 * the step follows the time each part usually takes.
 */
export function ReadingProgress({ host }: { host: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  const steps = readingSteps(host);
  const current = readingStepIndex(elapsed);
  return (
    <div className="ci-reading" role="status" aria-live="polite">
      <p className="ci-reading-now">
        {steps[current].text}
        <span className="ci-reading-time"> · {elapsed} giây</span>
      </p>
      <ol className="ci-reading-steps" aria-label="Các bước đọc website">
        {steps.slice(0, 4).map((step, i) => (
          <li
            key={step.at}
            className="ci-reading-step"
            data-state={i < current ? 'done' : i === current ? 'now' : 'next'}
          >
            {step.text}
          </li>
        ))}
      </ol>
      <p className="ci-reading-hint">
        Thường mất 20 đến 50 giây. Chỉ đọc chữ công khai trên trang, không lấy số tiền nào.
      </p>
    </div>
  );
}

/**
 * The first advisor turn on Hôm nay after a website read: which pages were read and by which
 * reader, then the first money question framed by what was understood.
 */
export function WebsiteNote() {
  const { websiteRead, intakeV2 } = useAopGraph();
  if (!websiteRead) {
    return null;
  }
  const { meta, host } = websiteRead;
  const pages = pagesReadText(meta);
  const lead = revenueLead(intakeV2.profile, intakeV2.facts, meta);
  return (
    <div className="ci-msg-advisor" data-website-read={readByModel(meta) ? 'ai' : RULES_MODEL}>
      <AdvisorLabel text="Đã đọc website" />
      <div className="ci-turn-card ci-website-note">
        <p title={readByModel(meta) ? pagesReadTitle(meta) : undefined}>
          {readByModel(meta)
            ? `Tôi đã đọc ${pages || 'trang chủ'} của ${host} và ghi lại điều hiểu được ở khung bên phải, kèm câu trên trang làm căn cứ.`
            : `Trang ${host} đọc bằng bộ đọc nhanh (${quickReadWhy(meta)}), nên chỉ lấy được ý chính. Anh/chị xem bên phải và sửa chỗ chưa đúng.`}
        </p>
      </div>
      {lead && (
        <div className="ci-need-fact">
          <FactAsk
            factKey="revenue"
            askId="website-revenue"
            question={lead}
            step="Câu hỏi đầu tiên về tiền"
          />
        </div>
      )}
    </div>
  );
}
