import { useEffect, useState } from 'react';
import { Copy, Link2, RefreshCw, X } from 'lucide-react';
import type { StrategyRecord } from 'librechat-data-provider';
import { useStrategyHeadTokenMutation } from '~/data-provider/Strategy';
import { useLocalize } from '~/hooks';
import { Btn } from './ui';

export default function HeadLink({
  companyId,
  head,
}: {
  companyId: string;
  head: StrategyRecord<'head'>;
}) {
  const localize = useLocalize();
  const mutation = useStrategyHeadTokenMutation(companyId);
  const [url, setUrl] = useState('');
  const [created, setCreated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setUrl('');
    setCreated(false);
  }, [companyId, head.id]);
  const change = (revoke = false) => {
    setUrl('');
    setCopied(false);
    setFailed(false);
    mutation.mutate(
      { headId: head.id, revoke },
      {
        onSuccess: (data) => {
          setCreated(!revoke);
          if ('url' in data) setUrl(data.url);
          mutation.reset();
        },
        onError: () => {
          setFailed(true);
          mutation.reset();
        },
      },
    );
  };
  const busy = !head.active || mutation.isLoading;
  return (
    <div className="hlink">
      <div className="row">
        <Btn small icon={created ? RefreshCw : Link2} disabled={busy} onClick={() => change()}>
          {localize(created ? 'com_strategy_link_rotate' : 'com_strategy_link_create')}
        </Btn>
        <Btn small ghost disabled={busy} onClick={() => change(true)}>
          {localize('com_strategy_link_revoke')}
        </Btn>
      </div>
      {url && (
        <div className="col">
          <p className="muted xs2">{localize('com_strategy_link_manual')}</p>
          <input
            aria-label={localize('com_strategy_link_label')}
            readOnly
            value={url}
            className="field"
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="row">
            <Btn
              small
              primary
              icon={Copy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                } catch {
                  setFailed(true);
                }
              }}
            >
              {localize(copied ? 'com_strategy_link_copied' : 'com_strategy_link_copy')}
            </Btn>
            <Btn small ghost icon={X} onClick={() => setUrl('')}>
              {localize('com_strategy_link_hide')}
            </Btn>
          </div>
        </div>
      )}
      {failed && (
        <p role="alert" className="err">
          {localize('com_strategy_public_error')}
        </p>
      )}
    </div>
  );
}
