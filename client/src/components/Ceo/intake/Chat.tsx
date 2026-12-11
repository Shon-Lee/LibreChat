import { useId, useState } from 'react';
import { useSetAtom } from 'jotai';
import { aop } from 'librechat-data-provider';
import { ExternalLink, FileText } from 'lucide-react';
import type { ChatExtra, ChatPhase } from '../aop/chat';
import { ELEMENT_NAMES, ELEMENT_PLACES } from '../research/elements';
import { sourceCount } from '../aop/chat';
import { THINKING_TEXT } from '../aop/ai';
import { studioPaneAtom } from './layout';
import { AdvisorLabel } from './parts';
import { useAopGraph } from '../aop';

const PHASE_LABEL: Record<ChatPhase, string> = {
  dossier: 'Hồ sơ',
  compute: 'Tính',
  search: 'Tìm',
  read: 'Đọc',
  check: 'Kiểm',
};

/** "tienphongnam.vn" from a page address; the address itself when it does not parse. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function StepList({ steps, id }: { steps: readonly aop.AiChatStep[]; id?: string }) {
  return (
    <ol className="ci-chat-steps" id={id}>
      {steps.map((step, i) => (
        <li key={i} data-phase={step.phase}>
          {step.phase && <span className="ci-chat-phase">{PHASE_LABEL[step.phase]}</span>}
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

/** The question on its way: each step the server sends, as it arrives; before the first, the wait. */
export function ChatLiveCard({ steps }: { steps: readonly aop.AiChatStep[] }) {
  return (
    <div className="ci-msg-advisor" data-thinking="true" data-chat-live="">
      <AdvisorLabel text="Quân sư kế hoạch" />
      <div className="ci-turn-card ci-chat-live" role="status" aria-live="polite">
        <p className="ci-chat-live-hd">
          {steps.length > 0 ? 'Đang tìm câu trả lời' : THINKING_TEXT}
        </p>
        {steps.length > 0 ? (
          <StepList steps={steps} />
        ) : (
          <span className="ci-skeleton" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Brings `el` to the top of the pane that scrolls it. `scrollIntoView` would also scroll the clipped
 * app shell on a phone and leave a blank strip under the bottom bar.
 */
function scrollInPane(el: HTMLElement, behavior: ScrollBehavior) {
  let box = el.parentElement;
  while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) {
    box = box.parentElement;
  }
  if (!box) {
    el.scrollIntoView({ block: 'start', behavior });
    return;
  }
  const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  box.scrollTo({ top: Math.max(0, top - 8), behavior });
}

/**
 * Opens a dossier element where it lives: its document, the document pane on a phone, the line itself
 * unfolded and scrolled to.
 */
function useOpenElement() {
  const { intakeV2, selectStudioArtifact } = useAopGraph();
  const setPane = useSetAtom(studioPaneAtom);
  return (id: aop.ElementId) => {
    const places = ELEMENT_PLACES[id];
    const docId = places.includes(intakeV2.activeArtifactId)
      ? intakeV2.activeArtifactId
      : places[0];
    if (docId !== intakeV2.activeArtifactId) {
      selectStudioArtifact(docId);
    }
    setPane('doc');
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let tries = 0;
    const reveal = () => {
      const line = document.querySelector<HTMLDetailsElement>(
        `#ci-artifact-stage details[data-element="${id}"]`,
      );
      if (!line) {
        tries += 1;
        if (tries < 10) {
          window.setTimeout(reveal, 60);
        }
        return;
      }
      line.open = true;
      scrollInPane(line, reduce ? 'auto' : 'smooth');
      line.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true });
    };
    window.setTimeout(reveal, 0);
  };
}

function Citation({ cite, open }: { cite: aop.AiChatCitation; open: (id: aop.ElementId) => void }) {
  if (cite.kind === 'web' && cite.url) {
    const host = hostOf(cite.url);
    const when = cite.publishedAt ? ` · ${cite.publishedAt}` : '';
    return (
      <a
        className="ci-chat-cite"
        data-kind="web"
        href={cite.url}
        target="_blank"
        rel="noopener noreferrer"
        title={cite.title}
        aria-label={`${cite.title}, ${host}${when}, mở trong thẻ mới`}
      >
        <ExternalLink size={12} aria-hidden="true" />
        <span>
          {host}
          {when}
        </span>
      </a>
    );
  }
  const id = cite.elementId;
  const label = id ? `${id} ${cite.title}` : cite.title;
  if (!id || !aop.isElementId(id)) {
    return (
      <span className="ci-chat-cite" data-kind="dossier">
        <FileText size={12} aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="ci-chat-cite"
      data-kind="dossier"
      data-element={id}
      title={ELEMENT_NAMES[id]}
      aria-label={`Mở ${id} ${cite.title} trong tài liệu`}
      onClick={() => open(id)}
    >
      <FileText size={12} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function AskForm({
  ask,
  answered,
  onAnswer,
}: {
  ask: aop.AiChatAsk;
  answered: boolean;
  onAnswer: (value: string) => void;
}) {
  const [value, setValue] = useState('');
  const inputId = useId();
  if (answered) {
    return (
      <p className="ci-chat-ask-done" data-chat-ask="answered">
        Đã gửi số cho câu: {ask.question}
      </p>
    );
  }
  return (
    <form
      className="ci-chat-ask"
      data-chat-ask=""
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) {
          onAnswer(value);
        }
      }}
    >
      <label htmlFor={inputId}>{ask.question}</label>
      <div className="ci-chat-ask-row">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="ci-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {ask.unit && <span className="ci-chat-ask-unit">{ask.unit}</span>}
        <button type="submit" className="ci-btn ci-btn-sm" disabled={!value.trim()}>
          Gửi
        </button>
      </div>
    </form>
  );
}

/**
 * What a chat answer carries beyond its text: the sums code did, its sources (a dossier element opens
 * in the document, a page opens in a new tab), the steps it took folded into one line, and one field
 * for each number it still needs from the owner.
 */
export function ChatExtras({ extra }: { extra?: ChatExtra }) {
  const { answerChatAsk } = useAopGraph();
  const openElement = useOpenElement();
  const [showSteps, setShowSteps] = useState(false);
  const stepsId = useId();
  if (!extra) {
    return null;
  }
  const sources = sourceCount(extra);
  return (
    <div className="ci-chat-extra" data-route={extra.route}>
      {extra.computed.length > 0 && (
        <ul className="ci-chat-computed" aria-label="Phép tính">
          {extra.computed.map((row) => (
            <li key={`${row.label}:${row.text}`}>
              <span className="ci-chat-computed-label">{row.label}:</span> {row.text}
            </li>
          ))}
        </ul>
      )}
      {extra.citations.length > 0 && (
        <div className="ci-chat-cites" role="group" aria-label="Nguồn">
          {extra.citations.map((cite, i) => (
            <Citation
              key={`${cite.url ?? cite.elementId ?? cite.title}:${i}`}
              cite={cite}
              open={openElement}
            />
          ))}
        </div>
      )}
      {extra.steps.length > 0 && (
        <div className="ci-chat-fold">
          <button
            type="button"
            className="ci-link-btn"
            data-chat-steps-toggle=""
            aria-expanded={showSteps}
            aria-controls={stepsId}
            onClick={() => setShowSteps((v) => !v)}
          >
            {sources > 0 ? `Đã xem ${sources} nguồn` : `Đã làm ${extra.steps.length} bước`}
          </button>
          {showSteps && <StepList steps={extra.steps} id={stepsId} />}
        </div>
      )}
      {extra.asks.map((ask, i) => (
        <AskForm
          key={`${ask.question}:${i}`}
          ask={ask}
          answered={extra.answered.includes(i)}
          onAnswer={(value) => answerChatAsk(extra.idx, i, value)}
        />
      ))}
    </div>
  );
}
