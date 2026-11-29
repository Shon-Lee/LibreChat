import { useState } from 'react';
import { MessageSquare, Plus } from 'lucide-react';
import type { StrategyProvenance, StrategyRecord } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import type { SourceInfo } from '../format';
import {
  useStrategyOverviewQuery,
  useStrategyOptionDecideMutation,
  useStrategyOptionRejectMutation,
  useStrategyResourceCreateMutation,
} from '~/data-provider/Strategy';
import {
  Btn,
  Callout,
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
import { formatDay, plainText } from '../format';
import { useAdvisor } from '../Advisor';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

type OptionSet = StrategyRecord<'options'>;
type OptionLabel = OptionSet['recommended'];
type Rule = StrategyRecord<'rule'>;

type Field = 'cost' | 'runway' | 'people' | 'fit' | 'evidence' | 'gain' | 'risk';

/** The comparison rows in the mockup's order; a row shows when any option fills it. */
const rows: { field: Field; key: TranslationKeys }[] = [
  { field: 'cost', key: 'com_ceo_options_row_cost' },
  { field: 'runway', key: 'com_ceo_options_row_runway' },
  { field: 'people', key: 'com_ceo_options_row_people' },
  { field: 'fit', key: 'com_ceo_options_row_fit' },
  { field: 'evidence', key: 'com_ceo_options_row_evidence' },
  { field: 'gain', key: 'com_ceo_options_row_gain' },
  { field: 'risk', key: 'com_ceo_options_row_risk' },
];

const fitTone: Record<string, string | undefined> = { green: 'grn', red: 'red', amber: 'amb' };

function cellText(option: OptionSet['options'][number], field: Field) {
  return field === 'fit' ? option.fit?.text : option[field];
}

function setProvenances(set: OptionSet, guard?: Rule): StrategyProvenance[] {
  return [
    ...provenancesOf(set.question),
    ...set.options.flatMap((option) => [
      ...provenancesOf(option.summary),
      ...provenancesOf(option.cost),
      ...provenancesOf(option.gain),
      ...provenancesOf(option.risk),
      ...provenancesOf(option.runway),
      ...provenancesOf(option.people),
      ...provenancesOf(option.evidence),
      ...provenancesOf(option.fit?.text),
    ]),
    ...provenancesOf(set.hedge),
    ...(guard ? [...provenancesOf(guard.ifText), ...provenancesOf(guard.thenText)] : []),
  ];
}

function NewComparison({ companyId }: { companyId: string }) {
  const localize = useLocalize();
  const create = useStrategyResourceCreateMutation(companyId, 'options');
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [optionA, setOptionA] = useState('');
  const [optionB, setOptionB] = useState('');
  const [preferred, setPreferred] = useState('');
  const distinct = optionA.trim() !== optionB.trim();
  if (!open)
    return (
      <Btn primary icon={Plus} onClick={() => setOpen(true)}>
        {localize('com_ceo_manual_options_add')}
      </Btn>
    );
  return (
    <form
      className="ifc form"
      aria-label={localize('com_ceo_manual_options_add')}
      onSubmit={(event) => {
        event.preventDefault();
        if (
          !question.trim() ||
          !optionA.trim() ||
          !optionB.trim() ||
          !distinct ||
          !preferred ||
          create.isLoading
        )
          return;
        create.mutate(
          {
            question: question.trim(),
            optionA: optionA.trim(),
            optionB: optionB.trim(),
            preferred,
          },
          {
            onSuccess: () => {
              setOpen(false);
              setQuestion('');
              setOptionA('');
              setOptionB('');
              setPreferred('');
            },
          },
        );
      }}
    >
      <label htmlFor="comparison-question">{localize('com_ceo_manual_options_question')}</label>
      <input
        id="comparison-question"
        className="field"
        required
        maxLength={500}
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
      />
      <label htmlFor="comparison-a">{localize('com_ceo_manual_options_label', { 0: 'A' })}</label>
      <input
        id="comparison-a"
        className="field"
        required
        maxLength={500}
        value={optionA}
        onChange={(event) => setOptionA(event.target.value)}
      />
      <label htmlFor="comparison-b">{localize('com_ceo_manual_options_label', { 0: 'B' })}</label>
      <input
        id="comparison-b"
        className="field"
        required
        maxLength={500}
        value={optionB}
        onChange={(event) => setOptionB(event.target.value)}
      />
      {optionA.trim() && !distinct && (
        <p role="alert">{localize('com_ceo_manual_options_distinct')}</p>
      )}
      <label htmlFor="comparison-pref">{localize('com_ceo_manual_options_preference')}</label>
      <select
        id="comparison-pref"
        className="field"
        required
        value={preferred}
        onChange={(event) => setPreferred(event.target.value)}
      >
        <option value="">—</option>
        <option value="A">{localize('com_ceo_manual_options_label', { 0: 'A' })}</option>
        <option value="B">{localize('com_ceo_manual_options_label', { 0: 'B' })}</option>
      </select>
      <div className="row">
        <Btn
          type="submit"
          primary
          disabled={
            create.isLoading ||
            !distinct ||
            !question.trim() ||
            !optionA.trim() ||
            !optionB.trim() ||
            !preferred
          }
        >
          {localize('com_ceo_save')}
        </Btn>
        <Btn
          disabled={create.isLoading}
          onClick={() => {
            create.reset();
            setOpen(false);
          }}
        >
          {localize('com_ceo_cancel')}
        </Btn>
      </div>
      {create.isError && (
        <p role="alert" className="err">
          {localize('com_strategy_start_save_error')}
        </p>
      )}
    </form>
  );
}

function OptionSetView({
  set,
  number,
  guard,
  sources,
  busy,
  failed,
  onDecide,
  onReject,
}: {
  set: OptionSet;
  number: number;
  guard?: Rule;
  sources: Record<string, SourceInfo>;
  busy: boolean;
  failed: boolean;
  onDecide: (label: OptionLabel) => void;
  onReject: () => void;
}) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const questionId = `ceo-opt-q-${set.id}`;
  const question = plainText(set.question);
  const names = set.options.map((option) => `${option.label} · ${plainText(option.summary)}`);
  const manual = set.createdVia === 'owner_form';
  const recommended = localize(
    manual ? 'com_ceo_manual_options_preference' : 'com_ceo_options_recommended',
  );
  const chosen = names[set.options.findIndex((option) => option.label === set.decidedLabel)];
  const ask =
    set.status === 'decided' && chosen
      ? localize('com_ceo_options_ask_decided', { 0: question, 1: chosen })
      : localize(manual ? 'com_ceo_manual_options_ask' : 'com_ceo_options_ask', {
          0: question,
          1: names.join('; '),
          2: set.recommended,
        });
  return (
    <article className="optset" aria-labelledby={questionId}>
      <div>
        <div className="muted sm2">
          {manual
            ? localize('com_ceo_manual_options_by_owner')
            : (set.caption ?? localize('com_ceo_options_kicker', { 0: number }))}
        </div>
        <h2 id={questionId} className="optq">
          <Txt value={set.question} sources={sources} />
        </h2>
        {manual && set.status === 'proposed' && (
          <p>
            {recommended} {set.recommended}
          </p>
        )}
      </div>
      <div className="tbw">
        <table className="tb2 opt stack" aria-labelledby={questionId}>
          <thead>
            <tr>
              <td />
              {set.options.map((option) => (
                <th
                  key={option.label}
                  scope="col"
                  className={cn(option.label === set.recommended && 'pick')}
                >
                  {option.label} · <Txt value={option.summary} sources={sources} />
                  {option.label === set.recommended && (
                    <span className="sr-only"> ({recommended})</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((row) =>
                set.options.some((option) => cellText(option, row.field)?.text.trim()),
              )
              .map((row) => (
                <tr key={row.field}>
                  <th scope="row">{localize(row.key)}</th>
                  {set.options.map((option, index) => {
                    const pick = option.label === set.recommended;
                    const tone = row.field === 'fit' ? fitTone[option.fit?.tone ?? ''] : undefined;
                    return (
                      <td
                        key={option.label}
                        className={cn(pick && 'pick', tone)}
                        data-l={pick ? `${names[index]} · ${recommended}` : names[index]}
                      >
                        <Txt value={cellText(option, row.field)} sources={sources} />
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {set.hedge ? (
        <Callout>
          <b>{localize('com_ceo_options_guard')}</b> <Txt value={set.hedge} sources={sources} />
        </Callout>
      ) : (
        guard && (
          <Callout>
            <b>{localize('com_ceo_options_guard')}</b> {localize('com_ceo_ifthen_if')}{' '}
            <Txt value={guard.ifText} sources={sources} />, {localize('com_ceo_options_guard_then')}{' '}
            <Txt value={guard.thenText} sources={sources} />
          </Callout>
        )
      )}
      <div className="row">
        {set.status === 'proposed' && (
          <>
            {set.options.map((option, index) => (
              <Btn
                key={option.label}
                primary={option.label === set.recommended}
                disabled={busy}
                aria-label={`${localize('com_ceo_options_choose', { 0: option.label })}: ${names[index]}`}
                onClick={() => onDecide(option.label)}
              >
                {localize('com_ceo_options_choose', { 0: option.label })}
              </Btn>
            ))}
            <Btn ghost disabled={busy} onClick={onReject}>
              {localize('com_strategy_dismiss')}
            </Btn>
          </>
        )}
        {set.status === 'decided' && (
          <Label tone="green">
            {localize('com_ceo_options_decided', {
              0: set.decidedLabel ?? '',
              1: formatDay(set.decidedAt ?? set.updatedAt),
            })}
          </Label>
        )}
        {set.status === 'rejected' && (
          <Label>{localize('com_ceo_options_rejected', { 0: formatDay(set.updatedAt) })}</Label>
        )}
        <Btn
          className="push"
          icon={MessageSquare}
          disabled={!advisor.ready}
          onClick={() => advisor.open(ask)}
        >
          {localize('com_strategy_ask_advisor')}
        </Btn>
      </div>
      {failed && (
        <p role="alert" className="err">
          {localize('com_strategy_start_save_error')}
        </p>
      )}
    </article>
  );
}

export default function OptionsPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const query = useStrategyOverviewQuery(companyId);
  const decide = useStrategyOptionDecideMutation(companyId ?? '');
  const reject = useStrategyOptionRejectMutation(companyId ?? '');
  const sets = [...(query.data?.options.items ?? [])].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const guard =
    sets[0]?.createdVia !== 'owner_form'
      ? query.data?.ifThens.items.find((rule) => rule.status === 'watching')
      : undefined;
  const sources = useSources(
    companyId,
    webSourceIds(
      sets.flatMap((set, index) => setProvenances(set, index === 0 ? guard : undefined)),
    ),
  );
  const head = (
    <PageHead
      title={localize('com_strategy_nav_options')}
      group={localize('com_ceo_strategy_year', { 0: strategyYear(query.data) })}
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
  const busy = decide.isLoading || reject.isLoading;
  return (
    <>
      {head}
      <Page>
        <h1 className="sr-only">{localize('com_strategy_nav_options')}</h1>
        <NewComparison key={companyId} companyId={companyId} />
        {sets.length === 0 ? (
          <StateBox kind="empty">
            {localize('com_strategy_empty_options')}
            <span className="row">
              <Btn
                icon={MessageSquare}
                disabled={!advisor.ready}
                onClick={() => advisor.open(localize('com_strategy_starter_options'))}
              >
                {localize('com_strategy_ask_advisor')}
              </Btn>
            </span>
          </StateBox>
        ) : (
          sets.map((set, index) => (
            <OptionSetView
              key={set.id}
              set={set}
              number={sets.length - index}
              guard={index === 0 ? guard : undefined}
              sources={sources}
              busy={busy}
              failed={
                (decide.isError && decide.variables?.optionId === set.id) ||
                (reject.isError && reject.variables === set.id)
              }
              onDecide={(label) => decide.mutate({ optionId: set.id, label })}
              onReject={() => reject.mutate(set.id)}
            />
          ))
        )}
      </Page>
    </>
  );
}
