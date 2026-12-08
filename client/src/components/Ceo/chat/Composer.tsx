import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { CEO_LIMITS } from 'librechat-data-provider';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Compass,
  Flame,
  Paperclip,
  SendHorizontal,
  X,
} from 'lucide-react';
import type { CeoFile, CeoSkillMode } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks/useLocalize';
import { useVoice, useVoiceAvailability } from '../voice/hook';
import { useCeoUploadFileMutation } from '~/data-provider';
import { FilePillView, fileKindOf } from './FilePill';
import { MicButton, VoiceNotice } from './Mic';
import { voiceEnabledAtom } from '../store';
import { formatBytes } from '../format';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';

const ACCEPT = '.xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp';
const ALLOWED = /\.(xlsx|xls|csv|pdf|png|jpe?g|webp)$/i;

type Problem =
  | { kind: 'too_large'; name: string; size: number; limit: number }
  | { kind: 'bad_type'; name: string }
  | { kind: 'too_many'; max: number }
  | { kind: 'unreadable'; name: string };

interface Pending {
  key: string;
  name: string;
  size: number;
  mime: string;
  status: 'uploading' | 'error' | 'done';
  file?: CeoFile;
}

export interface ComposerHandle {
  focus: () => void;
  setText: (text: string) => void;
  pickFile: () => void;
  addFiles: (files: File[]) => void;
}

interface SkillItem {
  mode: CeoSkillMode;
  labelKey: TranslationKeys;
  descKey: TranslationKeys;
}

const AUTO_ITEM: SkillItem = {
  mode: 'auto',
  labelKey: 'com_cos_skill_auto',
  descKey: 'com_cos_desc_auto',
};

/** Two consulting groups: strategy/market/SBSC first, then pressure-test & operational unblockers. */
export const SKILL_GROUPS: { key: string; labelKey: TranslationKeys; items: SkillItem[] }[] = [
  {
    key: 'strategy',
    labelKey: 'com_cos_skill_group_strategy',
    items: [
      { mode: 'market-scan', labelKey: 'com_cos_skill_market', descKey: 'com_cos_desc_market' },
      { mode: 'swot-tows', labelKey: 'com_cos_skill_swot', descKey: 'com_cos_desc_swot' },
      { mode: 'options-gate', labelKey: 'com_cos_skill_options', descKey: 'com_cos_desc_options' },
      { mode: 'sbsc-map', labelKey: 'com_cos_skill_sbsc', descKey: 'com_cos_desc_sbsc' },
      { mode: 'apqc-breakdown', labelKey: 'com_cos_skill_apqc', descKey: 'com_cos_desc_apqc' },
    ],
  },
  {
    key: 'ops',
    labelKey: 'com_cos_skill_group_ops',
    items: [
      { mode: 'grill-me', labelKey: 'com_cos_skill_grill', descKey: 'com_cos_desc_grill' },
      { mode: 'diagnose', labelKey: 'com_cos_skill_diagnose', descKey: 'com_cos_desc_diagnose' },
      { mode: 'triage-cash', labelKey: 'com_cos_skill_cash', descKey: 'com_cos_desc_cash' },
      { mode: 'whale-curve', labelKey: 'com_cos_skill_whale', descKey: 'com_cos_desc_whale' },
      { mode: 'capex-gate', labelKey: 'com_cos_skill_capex', descKey: 'com_cos_desc_capex' },
      { mode: 'negotiate', labelKey: 'com_cos_skill_negotiate', descKey: 'com_cos_desc_negotiate' },
      { mode: 'org-bonus', labelKey: 'com_cos_skill_bonus', descKey: 'com_cos_desc_bonus' },
    ],
  },
];

const SKILL_ITEMS: SkillItem[] = [AUTO_ITEM, ...SKILL_GROUPS.flatMap((group) => group.items)];

export const SKILL_PLACEHOLDER: Record<CeoSkillMode, TranslationKeys> = {
  auto: 'com_cos_composer_placeholder',
  'market-scan': 'com_cos_placeholder_market',
  'swot-tows': 'com_cos_placeholder_swot',
  'options-gate': 'com_cos_placeholder_options',
  'sbsc-map': 'com_cos_placeholder_sbsc',
  'apqc-breakdown': 'com_cos_placeholder_apqc',
  'grill-me': 'com_cos_placeholder_grill',
  diagnose: 'com_cos_placeholder_diagnose',
  'triage-cash': 'com_cos_placeholder_cash',
  'whale-curve': 'com_cos_placeholder_whale',
  'capex-gate': 'com_cos_placeholder_capex',
  negotiate: 'com_cos_placeholder_negotiate',
  'org-bonus': 'com_cos_placeholder_bonus',
};

const Composer = forwardRef<
  ComposerHandle,
  {
    busy: boolean;
    skillMode?: CeoSkillMode;
    onSkillModeChange?: (mode: CeoSkillMode) => void;
    onSend: (text: string, fileIds: string[], skillMode?: CeoSkillMode) => boolean | void;
  }
>(function Composer({ busy, skillMode = 'auto', onSkillModeChange, onSend }, ref) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const upload = useCeoUploadFileMutation(company.id);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Pending[]>([]);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [removed, setRemoved] = useState<{ item: Pending; index: number } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const cancelled = useRef(new Set<string>());
  const textRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const textValue = useRef(text);
  textValue.current = text;
  const voiceEnabled = useAtomValue(voiceEnabledAtom);
  const voiceAvailability = useVoiceAvailability();
  const getText = useCallback(() => textValue.current, []);
  const voice = useVoice({ getText, setText, maxChars: CEO_LIMITS.messageChars });
  const showMic = voiceEnabled && voiceAvailability === 'ready';

  const resize = () => {
    const node = textRef.current;
    if (!node) {
      return;
    }
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, 180)}px`;
  };

  useEffect(resize, [text]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const addFiles = useCallback(
    (list: File[]) => {
      const room = CEO_LIMITS.filesPerMessage - files.length;
      setProblem(list.length > room ? { kind: 'too_many', max: CEO_LIMITS.filesPerMessage } : null);
      for (const file of list.slice(0, Math.max(0, room))) {
        if (!ALLOWED.test(file.name)) {
          setProblem({ kind: 'bad_type', name: file.name });
          continue;
        }
        const limit = file.type.startsWith('image/') ? CEO_LIMITS.imageBytes : CEO_LIMITS.fileBytes;
        if (file.size > limit) {
          setProblem({ kind: 'too_large', name: file.name, size: file.size, limit });
          continue;
        }
        const key = `${file.name}-${file.size}-${Date.now()}`;
        setFiles((prev) => [
          ...prev,
          { key, name: file.name, size: file.size, mime: file.type, status: 'uploading' },
        ]);
        upload.mutate(file, {
          onSuccess: (stored) => {
            if (cancelled.current.has(key)) {
              return;
            }
            setFiles((prev) =>
              prev.map((item) =>
                item.key === key ? { ...item, status: 'done', file: stored } : item,
              ),
            );
          },
          onError: () => {
            if (cancelled.current.has(key)) {
              return;
            }
            setFiles((prev) => prev.filter((item) => item.key !== key));
            setProblem({ kind: 'unreadable', name: file.name });
          },
        });
      }
    },
    [files.length, upload],
  );

  useImperativeHandle(
    ref,
    () => ({
      focus: () => textRef.current?.focus(),
      setText: (value: string) => {
        setText(value);
        requestAnimationFrame(() => {
          const node = textRef.current;
          if (node) {
            node.focus();
            node.setSelectionRange(value.length, value.length);
          }
        });
      },
      pickFile: () => inputRef.current?.click(),
      addFiles,
    }),
    [addFiles],
  );

  useEffect(() => {
    if (!removed) {
      return;
    }
    const timer = setTimeout(() => setRemoved(null), 5000);
    return () => clearTimeout(timer);
  }, [removed]);

  const removeFile = (item: Pending) => {
    const index = files.findIndex((other) => other.key === item.key);
    setFiles((prev) => prev.filter((other) => other.key !== item.key));
    if (item.status === 'uploading') {
      cancelled.current.add(item.key);
      toast(localize('com_cos_upload_cancelled', { name: item.name }));
      return;
    }
    setRemoved({ item, index });
  };

  const undoRemove = () => {
    if (!removed) {
      return;
    }
    setFiles((prev) => {
      const next = [...prev];
      next.splice(Math.min(removed.index, next.length), 0, removed.item);
      return next.slice(0, CEO_LIMITS.filesPerMessage);
    });
    setRemoved(null);
  };

  const pickAnother = () => {
    setProblem(null);
    inputRef.current?.click();
  };

  const problemText = (() => {
    if (!problem) {
      return null;
    }
    if (problem.kind === 'too_large') {
      return localize('com_cos_upload_too_big', {
        name: problem.name,
        size: formatBytes(problem.size),
        mb: Math.round(problem.limit / 1024 / 1024),
      });
    }
    if (problem.kind === 'bad_type') {
      return localize('com_cos_upload_bad_type', { name: problem.name });
    }
    if (problem.kind === 'too_many') {
      return localize('com_cos_upload_too_many', { n: problem.max });
    }
    return localize('com_cos_upload_unreadable', { name: problem.name });
  })();

  const uploading = files.some((item) => item.status === 'uploading');
  const ready = files.filter((item) => item.status === 'done' && item.file);
  const canSend =
    !busy && !uploading && !voice.busy && (text.trim().length > 0 || ready.length > 0);

  const send = () => {
    if (!canSend) {
      return;
    }
    const body = text.trim() || localize('com_cos_files_default_text');
    const fileIds = ready.map((item) => item.file?.id ?? '');
    const accepted =
      skillMode !== 'auto' ? onSend(body, fileIds, skillMode) : onSend(body, fileIds);
    if (accepted !== false) {
      setText('');
      setFiles([]);
      setMenuOpen(false);
      voice.dismiss();
      // The chosen skill mode stays on for the next message; the owner switches it back to Auto.
    }
  };

  const activeItem = SKILL_ITEMS.find((i) => i.mode === skillMode) ?? SKILL_ITEMS[0];

  const renderOption = (item: SkillItem) => {
    const selected = item.mode === skillMode;
    return (
      <button
        key={item.mode}
        type="button"
        role="menuitemradio"
        aria-checked={selected}
        className="cos-mode-option"
        data-mode={item.mode}
        data-selected={selected ? 'true' : undefined}
        onClick={() => {
          onSkillModeChange?.(item.mode);
          setMenuOpen(false);
          textRef.current?.focus();
        }}
      >
        <div className="cos-mode-opt-main">
          <strong>{localize(item.labelKey)}</strong>
          <span>{localize(item.descKey)}</span>
        </div>
        {selected && <Check size={15} aria-hidden="true" />}
      </button>
    );
  };

  return (
    <div className="cos-composer-wrap">
      {problem && (
        <div className="cos-upload-banner" data-kind={problem.kind} role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <p>{problemText}</p>
          <div className="cos-upload-banner-act">
            {problem.kind !== 'too_many' && (
              <button type="button" className="cos-btn cos-btn-xs" onClick={pickAnother}>
                {localize('com_cos_upload_pick_other')}
              </button>
            )}
            {problem.kind === 'unreadable' && (
              <button
                type="button"
                className="cos-btn cos-btn-xs cos-btn-ghost"
                onClick={() => {
                  setProblem(null);
                  textRef.current?.focus();
                }}
              >
                {localize('com_cos_upload_type_instead')}
              </button>
            )}
            <button
              type="button"
              className="cos-icon-btn cos-icon-btn-sm"
              onClick={() => setProblem(null)}
              aria-label={localize('com_cos_close')}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {showMic && (
        <VoiceNotice
          state={voice.state}
          warming={voice.warming}
          onRetry={() => {
            voice.dismiss();
            voice.start();
          }}
          onDismiss={() => {
            voice.dismiss();
            textRef.current?.focus();
          }}
        />
      )}
      {removed && (
        <div className="cos-upload-undo" role="status">
          <span>{localize('com_cos_upload_removed', { name: removed.item.name })}</span>
          <button type="button" className="cos-link" onClick={undoRemove}>
            {localize('com_cos_undo')}
          </button>
        </div>
      )}
      <div className="cos-composer" data-skill={skillMode !== 'auto' ? skillMode : undefined}>
        {files.length > 0 && (
          <div className="cos-composer-files">
            {files.map((item) => (
              <FilePillView
                key={item.key}
                name={item.name}
                kind={fileKindOf(item.name, item.mime)}
                size={item.size}
                status={item.status === 'done' ? undefined : item.status}
                onRemove={() => removeFile(item)}
              />
            ))}
          </div>
        )}
        <label htmlFor="cos-composer-input" className="sr-only">
          {localize('com_cos_composer_label')}
        </label>
        <textarea
          id="cos-composer-input"
          ref={textRef}
          rows={1}
          value={text}
          readOnly={voice.busy}
          maxLength={CEO_LIMITS.messageChars}
          placeholder={localize(SKILL_PLACEHOLDER[skillMode])}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && voice.listening) {
              event.preventDefault();
              voice.stop();
              return;
            }
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          onPaste={(event) => {
            const pasted = Array.from(event.clipboardData.files);
            if (pasted.length > 0) {
              event.preventDefault();
              addFiles(pasted);
            }
          }}
        />
        <div className="cos-composer-row">
          <button
            type="button"
            className="cos-btn cos-btn-sm cos-btn-ghost"
            onClick={() => inputRef.current?.click()}
          >
            <Paperclip size={16} aria-hidden="true" />
            {localize('com_cos_attach')}
          </button>
          {showMic && (
            <MicButton
              listening={voice.listening}
              disabled={voice.state === 'transcribing'}
              onStart={voice.start}
              onStop={voice.stop}
            />
          )}
          {onSkillModeChange && (
            <div className="cos-mode-picker" ref={menuWrapRef}>
              <button
                type="button"
                className="cos-mode-trigger"
                data-active={skillMode !== 'auto' ? 'true' : undefined}
                aria-expanded={menuOpen}
                aria-haspopup="true"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                {skillMode === 'grill-me' ? (
                  <Flame size={14} aria-hidden="true" />
                ) : (
                  <Compass size={14} aria-hidden="true" />
                )}
                <span>
                  {localize(skillMode === 'auto' ? 'com_cos_mode_btn_auto' : activeItem.labelKey)}
                </span>
                <ChevronDown size={13} aria-hidden="true" />
              </button>
              {skillMode !== 'auto' && (
                <button
                  type="button"
                  className="cos-mode-clear"
                  onClick={() => {
                    onSkillModeChange('auto');
                    textRef.current?.focus();
                  }}
                  aria-label={localize('com_cos_mode_clear_aria')}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
              {menuOpen && (
                <div
                  className="cos-mode-popover"
                  role="menu"
                  aria-label={localize('com_cos_mode_menu_heading')}
                >
                  <div className="cos-mode-popover-title">
                    {localize('com_cos_mode_menu_heading')}
                  </div>
                  {renderOption(AUTO_ITEM)}
                  {SKILL_GROUPS.map((group) => (
                    <div
                      key={group.key}
                      className="cos-mode-group"
                      role="group"
                      aria-label={localize(group.labelKey)}
                    >
                      <div className="cos-mode-group-label" aria-hidden="true">
                        {localize(group.labelKey)}
                      </div>
                      {group.items.map(renderOption)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            data-testid="cos-file-input"
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []));
              event.target.value = '';
            }}
          />
          {uploading ? (
            <span className="cos-composer-hint" id="cos-send-reason">
              {localize('com_cos_send_wait_upload')}
            </span>
          ) : (
            <span className="cos-composer-hint cos-hide-phone">
              {localize('com_cos_composer_hint')}
            </span>
          )}
          <span className="cos-grow cos-composer-gap" />
          <button
            type="button"
            className="cos-btn cos-btn-pri cos-btn-sm"
            onClick={send}
            disabled={!canSend}
            aria-label={localize('com_cos_send')}
            aria-describedby={uploading ? 'cos-send-reason' : undefined}
          >
            <SendHorizontal size={16} aria-hidden="true" />
            <span className="cos-hide-phone">{localize('com_cos_send')}</span>
          </button>
        </div>
      </div>
    </div>
  );
});

export default Composer;
