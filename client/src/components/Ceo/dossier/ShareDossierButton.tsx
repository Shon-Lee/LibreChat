import { useCallback, useEffect, useRef, useState } from 'react';
import { Link2 } from 'lucide-react';
import type { CeoDossierShareAction, CeoDossierShareInfo } from 'librechat-data-provider';
import { useCeoDossierShareMutation } from '~/data-provider';
import { useLocalize } from '~/hooks';

type ShareVerb = CeoDossierShareAction['action'];

export function dossierShareUrl(info: CeoDossierShareInfo | null, origin: string): string | null {
  if (!info?.enabled || !info.token) {
    return null;
  }
  return `${origin}/dossier/${encodeURIComponent(info.token)}`;
}

/** "Lấy link Báo cáo": enables the public link on first open, then copy / open / rotate / revoke. */
export default function ShareDossierButton({
  companyId,
  docId,
}: {
  companyId: string;
  docId: string;
}) {
  const localize = useLocalize();
  const share = useCeoDossierShareMutation(companyId);
  const { mutate } = share;
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<CeoDossierShareInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const url = dossierShareUrl(info, window.location.origin);

  const run = useCallback(
    (action: ShareVerb) => {
      setFailed(false);
      setCopied(false);
      mutate(
        { docId, action },
        {
          onSuccess: (next) => setInfo(next),
          onError: () => setFailed(true),
        },
      );
    },
    [docId, mutate],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    if (!info?.enabled) {
      run('enable');
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
    // Enabling only on the open transition; later actions are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const copy = async () => {
    if (!url) {
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="dsr-share" ref={wrapRef}>
      <button
        type="button"
        className="dsr-btn dsr-btn-primary"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <Link2 size={14} aria-hidden="true" />
        {localize('com_cos_dsr_share')}
      </button>
      {open && (
        <div className="dsr-share-panel" role="dialog" aria-label={localize('com_cos_dsr_share')}>
          <p className="dsr-h">{localize('com_cos_dsr_share_title')}</p>
          {share.isLoading && !url ? (
            <p className="dsr-share-note" aria-live="polite">
              {localize('com_cos_dsr_share_loading')}
            </p>
          ) : null}
          {url ? (
            <>
              <input
                className="dsr-share-url"
                readOnly
                spellCheck={false}
                value={url}
                aria-label={localize('com_cos_dsr_share_url')}
                onFocus={(event) => event.currentTarget.select()}
              />
              <div className="dsr-share-row">
                <button type="button" className="dsr-btn dsr-btn-primary" onClick={copy}>
                  {localize('com_cos_dsr_share_copy')}
                </button>
                <a className="dsr-btn" href={url} target="_blank" rel="noopener noreferrer">
                  {`${localize('com_cos_dsr_share_open')} ↗`}
                </a>
              </div>
              {copied ? (
                <p className="dsr-share-ok" role="status">
                  {localize('com_cos_dsr_share_copied')}
                </p>
              ) : null}
              <div className="dsr-share-row">
                <button
                  type="button"
                  className="dsr-btn"
                  disabled={share.isLoading}
                  onClick={() => run('rotate')}
                >
                  {localize('com_cos_dsr_share_rotate')}
                </button>
                <button
                  type="button"
                  className="dsr-btn dsr-btn-danger"
                  disabled={share.isLoading}
                  onClick={() => run('revoke')}
                >
                  {localize('com_cos_dsr_share_revoke')}
                </button>
              </div>
              <p className="dsr-share-note">{localize('com_cos_dsr_share_note')}</p>
            </>
          ) : null}
          {!url && !share.isLoading && info && !info.enabled ? (
            <>
              <p className="dsr-share-note" role="status">
                {localize('com_cos_dsr_share_revoked')}
              </p>
              <div className="dsr-share-row">
                <button type="button" className="dsr-btn" onClick={() => run('enable')}>
                  {localize('com_cos_dsr_share_enable')}
                </button>
              </div>
            </>
          ) : null}
          {failed ? (
            <p className="dsr-share-err" role="alert">
              {localize('com_cos_dsr_share_error')}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
