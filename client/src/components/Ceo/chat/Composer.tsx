import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useAtomValue } from 'jotai';
import { CEO_LIMITS } from 'librechat-data-provider';
import { AlertTriangle, Paperclip, SendHorizontal, X } from 'lucide-react';
import type { CeoFile } from 'librechat-data-provider';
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

const Composer = forwardRef<
  ComposerHandle,
  {
    busy: boolean;
    onSend: (text: string, fileIds: string[]) => boolean | void;
  }
>(function Composer({ busy, onSend }, ref) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const upload = useCeoUploadFileMutation(company.id);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Pending[]>([]);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [removed, setRemoved] = useState<{ item: Pending; index: number } | null>(null);
  const cancelled = useRef(new Set<string>());
  const textRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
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
    const accepted = onSend(
      body,
      ready.map((item) => item.file?.id ?? ''),
    );
    if (accepted !== false) {
      setText('');
      setFiles([]);
      voice.dismiss();
    }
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
      <div className="cos-composer">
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
          placeholder={localize('com_cos_composer_placeholder')}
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
