import { memo } from 'react';
import { CalendarCheck, FileText, PanelRight } from 'lucide-react';
import type { CeoMessage, CeoStrategyBlockKey } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { useCeoDocQuery } from '~/data-provider';
import { STATUS_LABEL } from '../format';
import { BLOCK_META } from '../plan/strategy';
import InsightCard from './InsightCard';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import FilePill from './FilePill';

function renderInline(line: string): ReactNode {
  if (!line.includes('**')) {
    return line;
  }
  return line
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, idx) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
        <strong key={idx}>{part.slice(2, -2)}</strong>
      ) : (
        part
      ),
    );
}

/** Paragraphs split on blank lines; lines starting with "- " become a list. */
function renderText(text: string): ReactNode[] {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block, index) => {
      const lines = block.split('\n');
      if (lines.every((line) => /^\s*[-•]\s+/.test(line))) {
        return (
          <ul key={index}>
            {lines.map((line, i) => (
              <li key={i}>{renderInline(line.replace(/^\s*[-•]\s+/, ''))}</li>
            ))}
          </ul>
        );
      }
      return (
        <p key={index}>
          {lines.map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {renderInline(line)}
            </span>
          ))}
        </p>
      );
    });
}

function DocAnchor({
  docId,
  action,
  open,
  onOpen,
}: {
  docId: string;
  action?: CeoMessage['docAction'];
  open: boolean;
  onOpen: (docId: string) => void;
}) {
  const localize = useLocalize();
  const { company } = useCeo();
  const { data: doc } = useCeoDocQuery(company.id, docId);
  const weekly = action === 'weekly' || doc?.kind === 'weekly_tasks';
  let title = localize('com_cos_loading');
  if (doc?.kind === 'annual_plan') {
    title = localize('com_cos_plan_title', { year: doc.content.year });
  } else if (doc) {
    title = localize('com_cos_weekly_of', {
      date: doc.content.weekOf.split('-').reverse().join('/'),
    });
  }
  const sub = doc
    ? `${localize('com_cos_version', { v: doc.version })}, ${localize(STATUS_LABEL[doc.status]).toLowerCase()}`
    : '';
  return (
    <button
      type="button"
      className="cos-doc-anchor"
      aria-pressed={open}
      onClick={() => onOpen(docId)}
    >
      <span className="cos-doc-anchor-ico" aria-hidden="true">
        {weekly ? <CalendarCheck size={18} /> : <FileText size={18} />}
      </span>
      <span style={{ minWidth: 0 }}>
        <strong>{title}</strong>
        <span>
          {sub}
          {sub ? '. ' : ''}
          {localize(doc?.status === 'old' ? 'com_cos_anchor_revised' : 'com_cos_anchor_open')}
        </span>
      </span>
    </button>
  );
}

function Message({
  message,
  openDocId,
  onOpenDoc,
  quickReplies,
  onQuickReply,
  stageOpen,
  onOpenStage,
}: {
  message: CeoMessage;
  openDocId?: string | null;
  onOpenDoc: (docId: string) => void;
  quickReplies?: string[];
  onQuickReply?: (text: string) => void;
  /** The canvas block currently shown on the right-hand stage, if any. */
  stageOpen?: string | null;
  onOpenStage?: (block: CeoStrategyBlockKey) => void;
}) {
  const localize = useLocalize();
  const owner = message.role === 'owner';
  const blockKey = owner ? undefined : message.insight?.blockKey;
  const grillOptions = quickReplies ? (message.insight?.grillOptions ?? []) : [];
  return (
    <div className={`cos-msg ${owner ? 'cos-msg-owner' : 'cos-msg-advisor'}`}>
      {!owner && (
        <div className="cos-who">
          <span className="cos-who-mark" aria-hidden="true">
            TL
          </span>
          {localize('com_cos_advisor')}
        </div>
      )}
      {owner && <span className="sr-only">{localize('com_cos_you')}</span>}
      {message.fileIds.length > 0 && (
        <div className="cos-msg-files">
          {message.fileIds.map((id) => (
            <FilePill key={id} fileId={id} />
          ))}
        </div>
      )}
      <div className="cos-bubble">{renderText(message.text)}</div>
      {!owner && message.insight && (
        <InsightCard insight={message.insight} onApplyPrompt={onQuickReply} />
      )}
      {blockKey && onOpenStage && (
        <button
          type="button"
          className="cos-stage-toggle"
          aria-pressed={stageOpen === blockKey}
          onClick={() => onOpenStage(blockKey)}
        >
          <PanelRight size={15} aria-hidden="true" />
          <span>
            {localize('com_cos_stage_open', { block: localize(BLOCK_META[blockKey].title) })}
          </span>
        </button>
      )}
      {grillOptions.length > 0 && onQuickReply && (
        <div className="cos-grill-chips" role="group" aria-label={localize('com_cos_grill_pick')}>
          {grillOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="cos-grill-chip"
              data-recommended={opt.recommended || undefined}
              onClick={() => onQuickReply(opt.replyText)}
            >
              <span>{opt.label}</span>
              {opt.recommended && (
                <b className="cos-reco-badge">{localize('com_cos_recommended')}</b>
              )}
            </button>
          ))}
        </div>
      )}
      {message.docId && (
        <DocAnchor
          docId={message.docId}
          action={message.docAction}
          open={openDocId === message.docId}
          onOpen={onOpenDoc}
        />
      )}
      {grillOptions.length === 0 && quickReplies && quickReplies.length > 0 && onQuickReply && (
        <div className="cos-quick">
          {quickReplies.map((reply) => (
            <button key={reply} type="button" onClick={() => onQuickReply(reply)}>
              {reply}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default memo(Message);
