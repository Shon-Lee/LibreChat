import { Fragment, useEffect, useRef, useState } from 'react';
import { EyeOff, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { StrategyRecord } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import type { Tone } from '../ui';
import {
  useStrategyOverviewQuery,
  useStrategyResourceCreateMutation,
  useStrategyResourceDeleteMutation,
  useStrategyResourcePatchMutation,
} from '~/data-provider/Strategy';
import {
  Btn,
  Label,
  Page,
  PageHead,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import { cn, getResponseStatus } from '~/utils';
import { plainText } from '../format';
import { useLocalize } from '~/hooks';

type Rule = StrategyRecord<'rule'>;
type Draft = { ifText: string; thenText: string; earlySignal: string; watcherName: string };

const statusView: Record<Rule['status'], { tone: Tone; key: TranslationKeys; rank: number }> = {
  triggered: { tone: 'red', key: 'com_ceo_ifthen_status_triggered', rank: 0 },
  watching: { tone: 'neutral', key: 'com_ceo_ifthen_status_watching', rank: 1 },
  retired: { tone: 'neutral', key: 'com_ceo_ifthen_status_retired', rank: 2 },
};

const fields: { name: keyof Draft; label: TranslationKeys; hint: TranslationKeys; max: number }[] =
  [
    {
      name: 'ifText',
      label: 'com_ceo_ifthen_if',
      hint: 'com_ceo_ifthen_if_placeholder',
      max: 4000,
    },
    {
      name: 'thenText',
      label: 'com_ceo_ifthen_then',
      hint: 'com_ceo_ifthen_then_placeholder',
      max: 4000,
    },
    {
      name: 'earlySignal',
      label: 'com_ceo_ifthen_signal',
      hint: 'com_ceo_ifthen_signal_placeholder',
      max: 4000,
    },
    {
      name: 'watcherName',
      label: 'com_ceo_ifthen_watcher',
      hint: 'com_ceo_ifthen_watcher_placeholder',
      max: 160,
    },
  ];

const blank: Draft = { ifText: '', thenText: '', earlySignal: '', watcherName: '' };

function toDraft(rule: Rule): Draft {
  return {
    ifText: plainText(rule.ifText),
    thenText: plainText(rule.thenText),
    earlySignal: plainText(rule.earlySignal),
    watcherName: rule.watcherName,
  };
}

function ruleProvenances(rule: Rule) {
  return [
    ...provenancesOf(rule.ifText),
    ...provenancesOf(rule.thenText),
    ...provenancesOf(rule.earlySignal),
    ...provenancesOf(rule.prepared),
    ...provenancesOf(rule.statusNote),
  ];
}

/** Add or edit form: the four parts of a plan, all required, laid out like the card's rows. */
function RuleForm({
  id,
  title,
  initial,
  busy,
  failed,
  onSave,
  onCancel,
}: {
  id: string;
  title: string;
  initial: Draft;
  busy: boolean;
  failed: boolean;
  onSave: (draft: Draft) => void;
  onCancel: () => void;
}) {
  const localize = useLocalize();
  const first = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(initial);
  const complete = fields.every((field) => draft[field.name].trim());
  useEffect(() => first.current?.focus(), []);
  return (
    <form
      className="ifc form"
      aria-label={title}
      onSubmit={(event) => {
        event.preventDefault();
        if (!complete) return;
        onSave({
          ifText: draft.ifText.trim(),
          thenText: draft.thenText.trim(),
          earlySignal: draft.earlySignal.trim(),
          watcherName: draft.watcherName.trim(),
        });
      }}
    >
      {fields.map((field, index) => (
        <Fragment key={field.name}>
          <label htmlFor={`${id}-${field.name}`}>{localize(field.label)}</label>
          <input
            id={`${id}-${field.name}`}
            ref={index === 0 ? first : undefined}
            className="field"
            value={draft[field.name]}
            maxLength={field.max}
            required
            placeholder={localize(field.hint)}
            onChange={(event) => {
              const { value } = event.target;
              setDraft((prev) => ({ ...prev, [field.name]: value }));
            }}
          />
        </Fragment>
      ))}
      <div className="row">
        <Btn primary type="submit" disabled={busy || !complete}>
          {localize('com_ceo_save')}
        </Btn>
        <Btn onClick={onCancel}>{localize('com_ceo_cancel')}</Btn>
        {failed && (
          <span role="alert" className="err">
            {localize('com_strategy_start_save_error')}
          </span>
        )}
      </div>
    </form>
  );
}

export default function IfThenPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const query = useStrategyOverviewQuery(companyId);
  const create = useStrategyResourceCreateMutation(companyId ?? '', 'if-then');
  const patch = useStrategyResourcePatchMutation(companyId ?? '', 'if-then');
  const remove = useStrategyResourceDeleteMutation(companyId ?? '', 'if-then');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const confirmRef = useRef<HTMLSpanElement>(null);
  useEffect(() => confirmRef.current?.focus(), [confirmId]);
  const rules = [...(query.data?.ifThens.items ?? [])].sort(
    (a, b) =>
      statusView[a.status].rank - statusView[b.status].rank ||
      b.createdAt.localeCompare(a.createdAt),
  );
  const sources = useSources(companyId, webSourceIds(rules.flatMap(ruleProvenances)));
  const live = rules.filter((rule) => rule.status !== 'retired').length;
  const startAdding = () => {
    create.reset();
    setEditingId(null);
    setAdding(true);
  };
  const head = (
    <PageHead
      title={localize('com_strategy_nav_if_then')}
      group={localize('com_ceo_strategy_year', { 0: strategyYear(query.data) })}
      count={live || undefined}
      actions={
        companyId &&
        !query.isError && (
          <Btn primary small icon={Plus} onClick={startAdding}>
            {localize('com_ceo_ifthen_add')}
          </Btn>
        )
      }
    />
  );
  if (query.isLoading || !companyId)
    return (
      <>
        {head}
        <Page>
          <StateBox kind="loading" />
        </Page>
      </>
    );
  if (query.isError)
    return (
      <>
        {head}
        <Page>
          <StateBox kind="error" onRetry={() => query.refetch()} />
        </Page>
      </>
    );
  const busy = patch.isLoading || remove.isLoading;
  const save = (rule: Rule, draft: Draft) => {
    const before = toDraft(rule);
    const payload: Partial<Draft> = {};
    fields.forEach(({ name }) => {
      if (draft[name] !== before[name]) payload[name] = draft[name];
    });
    if (!Object.keys(payload).length) {
      setEditingId(null);
      return;
    }
    patch.mutate({ itemId: rule.id, payload }, { onSuccess: () => setEditingId(null) });
  };
  return (
    <>
      {head}
      <Page>
        <h1 className="sr-only">{localize('com_strategy_nav_if_then')}</h1>
        {adding && (
          <div className="ifc">
            <RuleForm
              id="ceo-if-new"
              title={localize('com_ceo_ifthen_add')}
              initial={blank}
              busy={create.isLoading}
              failed={create.isError}
              onCancel={() => setAdding(false)}
              onSave={(draft) =>
                create.mutate(draft, {
                  onSuccess: () => {
                    setAdding(false);
                    query.refetch();
                  },
                })
              }
            />
          </div>
        )}
        {rules.length === 0 && !adding && (
          <StateBox kind="empty">
            {localize('com_ceo_ifthen_empty')}
            <span className="row">
              <Btn primary icon={Plus} onClick={startAdding}>
                {localize('com_ceo_ifthen_add')}
              </Btn>
            </span>
          </StateBox>
        )}
        {rules.map((rule) => {
          const view = statusView[rule.status];
          const titleId = `ceo-if-${rule.id}`;
          const patchFailed = patch.isError && patch.variables?.itemId === rule.id;
          const removeFailed = remove.isError && remove.variables === rule.id;
          if (editingId === rule.id)
            return (
              <div key={rule.id} className="ifc">
                <RuleForm
                  id={`ceo-if-edit-${rule.id}`}
                  title={localize('com_strategy_edit')}
                  initial={toDraft(rule)}
                  busy={patch.isLoading}
                  failed={patchFailed}
                  onCancel={() => setEditingId(null)}
                  onSave={(draft) => save(rule, draft)}
                />
              </div>
            );
          return (
            <article
              key={rule.id}
              className={cn('ifc', rule.status === 'triggered' && 'hit')}
              aria-labelledby={titleId}
            >
              <div className="row">
                <h2 id={titleId} className="ifh">
                  {localize('com_ceo_ifthen_if')} <Txt value={rule.ifText} sources={sources} />
                </h2>
                <span className="grow" />
                <Label tone={view.tone}>
                  {rule.status === 'triggered' && rule.statusNote ? (
                    <Txt value={rule.statusNote} sources={sources} />
                  ) : (
                    localize(view.key)
                  )}
                </Label>
              </div>
              <div className="ift">
                <span>{localize('com_ceo_ifthen_then')}</span>
                <Txt value={rule.thenText} sources={sources} /> · {rule.watcherName}
              </div>
              {rule.prepared ? (
                <div className="ift">
                  <span>{localize('com_ceo_ifthen_prepared')}</span>
                  <Txt value={rule.prepared} sources={sources} />
                </div>
              ) : (
                <div className="ift">
                  <span>{localize('com_ceo_ifthen_signal')}</span>
                  <Txt value={rule.earlySignal} sources={sources} />
                </div>
              )}
              <div className="row acts">
                {confirmId === rule.id ? (
                  <>
                    <span ref={confirmRef} className="sm2" tabIndex={-1}>
                      {localize('com_ceo_ifthen_delete_confirm')}
                    </span>
                    <Btn
                      small
                      icon={Trash2}
                      disabled={busy}
                      aria-describedby={titleId}
                      onClick={() =>
                        remove.mutate(rule.id, {
                          onSuccess: () => setConfirmId(null),
                          onError: () => setConfirmId(null),
                        })
                      }
                    >
                      {localize('com_strategy_delete')}
                    </Btn>
                    <Btn small onClick={() => setConfirmId(null)}>
                      {localize('com_ceo_cancel')}
                    </Btn>
                  </>
                ) : (
                  <>
                    <Btn
                      small
                      ghost
                      icon={Pencil}
                      disabled={busy}
                      aria-describedby={titleId}
                      onClick={() => {
                        patch.reset();
                        setAdding(false);
                        setEditingId(rule.id);
                      }}
                    >
                      {localize('com_strategy_edit')}
                    </Btn>
                    <Btn
                      small
                      ghost
                      icon={rule.status === 'retired' ? RotateCcw : EyeOff}
                      disabled={busy}
                      aria-describedby={titleId}
                      onClick={() =>
                        patch.mutate({
                          itemId: rule.id,
                          payload: { status: rule.status === 'retired' ? 'watching' : 'retired' },
                        })
                      }
                    >
                      {localize(
                        rule.status === 'retired'
                          ? 'com_ceo_ifthen_rewatch'
                          : 'com_ceo_ifthen_retire',
                      )}
                    </Btn>
                    <Btn
                      small
                      ghost
                      icon={Trash2}
                      disabled={busy}
                      aria-describedby={titleId}
                      onClick={() => {
                        remove.reset();
                        setConfirmId(rule.id);
                      }}
                    >
                      {localize('com_strategy_delete')}
                    </Btn>
                  </>
                )}
              </div>
              {(patchFailed || removeFailed) && (
                <p role="alert" className="err">
                  {localize(
                    removeFailed && getResponseStatus(remove.error) === 409
                      ? 'com_ceo_ifthen_delete_referenced'
                      : 'com_strategy_start_save_error',
                  )}
                </p>
              )}
            </article>
          );
        })}
      </Page>
    </>
  );
}
