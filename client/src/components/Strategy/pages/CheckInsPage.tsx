import { useState } from 'react';
import { MessageSquare, Plus, Send } from 'lucide-react';
import type { StrategyOverview, StrategyRecord, StrategyText } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks';
import {
  useStrategyOverviewQuery,
  useStrategyHeadCreateMutation,
  useStrategyRoundOpenMutation,
  useStrategyRoundCloseMutation,
  useStrategyRoundCreateMutation,
} from '~/data-provider/Strategy';
import {
  AiIcon,
  Btn,
  Callout,
  Label,
  Page,
  PageHead,
  Pill,
  Sources,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import {
  addDays,
  initials,
  honorific,
  formatTime,
  weekdayKey,
  weekNumber,
  businessDay,
  businessMonday,
  formatShortDay,
} from '../format';
import { useAuthContext, useLocalize } from '~/hooks';
import HeadLink from '../HeadLink';
import { cn } from '~/utils';

type Head = StrategyRecord<'head'>;
type Round = StrategyRecord<'round'>;
type Answer = StrategyRecord<'answer'>;
type Summary = StrategyRecord<'summary'>;

type Row = { head: Head; tone: string; text?: string; at?: string; voice?: boolean };
type Group = { key: string; question: StrategyText; rows: Row[] };

const TONES = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];

const goalStatusKey: Record<string, TranslationKeys> = {
  on_track: 'com_ceo_checkins_goal_on_track',
  off_track: 'com_ceo_checkins_goal_off_track',
  needs_decision: 'com_ceo_checkins_goal_needs_decision',
  unknown: 'com_ceo_checkins_goal_unknown',
};

const defaultQuestionKeys: TranslationKeys[] = [
  'com_ceo_checkins_q1',
  'com_ceo_checkins_q2',
  'com_ceo_checkins_q3',
  'com_ceo_checkins_q4',
];

/** 24 hex characters: the id shape the API takes for new question items. */
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** "16:05" today, "27/10 16:05" on another day. */
function answeredAt(at: string): string {
  const time = formatTime(at);
  return businessDay(new Date(at)) === businessDay() ? time : `${formatShortDay(at)} ${time}`;
}

function toneOf(heads: Head[], headId: string): string {
  const index = heads.findIndex((head) => head.id === headId);
  return TONES[(index < 0 ? 0 : index) % TONES.length];
}

/** Answers regrouped by question, as the mockup reads: one card per question, one row per person. */
export function groupAnswers(round: Round, heads: Head[], answers: Answer[]): Group[] {
  const byHead = new Map(
    answers
      .filter((answer) => answer.roundId === round.id)
      .map((answer) => [answer.headId, answer]),
  );
  const groups = new Map<string, Group>();
  round.questions.forEach((set) => {
    const head = heads.find((item) => item.id === set.headId);
    if (!head) return;
    const answer = byHead.get(head.id);
    set.items.forEach((item) => {
      const key = item.text.text.trim().toLowerCase();
      const group = groups.get(key) ?? { key, question: item.text, rows: [] };
      const reply = answer?.answers.find((entry) => entry.questionId === item.id);
      group.rows.push({
        head,
        tone: toneOf(heads, head.id),
        text: reply?.text,
        at: reply ? answer?.submittedAt : undefined,
        voice: reply ? answer?.via === 'voice' : undefined,
      });
      groups.set(key, group);
    });
  });
  return Array.from(groups.values());
}

type Person = {
  head: Head;
  tone: string;
  at?: string;
  items: { id: string; question: StrategyText; text?: string }[];
};

/** Answers kept per person, for rounds where each team lead gets questions of their own. */
export function groupByPerson(round: Round, heads: Head[], answers: Answer[]): Person[] {
  const byHead = new Map(
    answers
      .filter((answer) => answer.roundId === round.id)
      .map((answer) => [answer.headId, answer]),
  );
  return round.questions.flatMap((set) => {
    const head = heads.find((item) => item.id === set.headId);
    if (!head) return [];
    const answer = byHead.get(head.id);
    const items = set.items.map((item) => ({
      id: item.id,
      question: item.text,
      text: answer?.answers.find((entry) => entry.questionId === item.id)?.text,
    }));
    return [{ head, tone: toneOf(heads, head.id), at: answer?.submittedAt, items }];
  });
}

/** The next week to ask about: this week, unless Friday 16:00 has already passed. */
export function nextRoundWindow(now = new Date()): { weekOf: string; closesAt: string } {
  const monday = businessMonday(now);
  const closesAt = `${addDays(monday, 4)}T09:00:00.000Z`;
  if (Date.parse(closesAt) > now.getTime()) return { weekOf: monday, closesAt };
  const next = addDays(monday, 7);
  return { weekOf: next, closesAt: `${addDays(next, 4)}T09:00:00.000Z` };
}

function summaryProvenances(summary: Summary) {
  return [
    ...summary.perGoal.flatMap((entry) => entry.bullets.flatMap(provenancesOf)),
    ...summary.flags.flatMap((flag) => provenancesOf(flag.note)),
    ...summary.ownerDecisions.flatMap(provenancesOf),
  ];
}

function SummaryCard({
  overview,
  summary,
  round,
  answered,
  asked,
  companyId,
}: {
  overview: StrategyOverview;
  summary: Summary;
  round: Round;
  answered: number;
  asked: number;
  companyId: string;
}) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const goals = overview.goals.items;
  const provenances = summaryProvenances(summary);
  const sources = useSources(companyId, webSourceIds(provenances));
  const blockers = summary.ownerDecisions.length + summary.flags.length;
  return (
    <section className="card pad sumc" aria-labelledby="ceo-sum-title">
      <div className="wsec" id="ceo-sum-title">
        <AiIcon />
        {localize('com_ceo_checkins_summary_title', {
          0: weekNumber(round.weekOf),
          1: answered,
          2: asked,
        })}
      </div>
      <div className="sm2 sumb">
        {summary.perGoal.map((entry) => {
          const index = goals.findIndex((goal) => goal.id === entry.goalId);
          const goal = goals[index];
          return (
            <p key={entry.goalId}>
              <b>
                {localize('com_ceo_checkins_goal_label', { 0: index + 1 })}
                {goal && ` · ${goal.metric}`}:
              </b>{' '}
              {localize(
                goalStatusKey[entry.status] ?? 'com_ceo_checkins_goal_unknown',
              ).toLowerCase()}
              {entry.bullets.length ? '.' : ''}
              {entry.bullets.map((bullet, bulletIndex) => (
                <span key={bulletIndex}>
                  {' '}
                  <Txt value={bullet} sources={sources} />
                </span>
              ))}
            </p>
          );
        })}
        {blockers > 0 && (
          <p className="dec">
            <b>{localize('com_ceo_checkins_needs_owner', { 0: honorific(user?.name) })}</b>{' '}
            {summary.ownerDecisions.map((decision, index) => (
              <span key={`d${index}`}>
                {index > 0 && ' · '}
                <Txt value={decision} sources={sources} />
              </span>
            ))}
            {summary.flags.map((flag, index) => {
              const head = overview.heads.items.find((item) => item.id === flag.headId);
              return (
                <span key={`${flag.headId}-${index}`}>
                  {(summary.ownerDecisions.length > 0 || index > 0) && ' · '}
                  {head?.name ?? localize('com_ceo_checkins_someone')}{' '}
                  <Txt value={flag.note} sources={sources} />
                </span>
              );
            })}
          </p>
        )}
      </div>
      <Sources provenances={provenances} sources={sources} />
    </section>
  );
}

function PersonCard({ person, draft }: { person: Person; draft?: boolean }) {
  const localize = useLocalize();
  const { head, at } = person;
  return (
    <section className="tbw" aria-label={head.name}>
      <div className="tt ansh">
        <span className={cn('av', person.tone)} aria-hidden="true">
          {initials(head.name)}
        </span>
        <b>{head.name}</b>
        <span className="muted sm2">
          · {head.role}
          {at && ` · ${formatShortDay(at)} ${formatTime(at)}`}
        </span>
        {!at && !draft && (
          <span className="end">
            <Label tone="amber">{localize('com_ceo_checkins_no_answer')}</Label>
          </span>
        )}
      </div>
      <ul className="answers">
        {person.items.map((item) => (
          <li key={item.id} className={cn('qa', !item.text && !draft && 'miss')}>
            <p className="q">
              <Txt value={item.question} />
            </p>
            {item.text && <p>{item.text}</p>}
            {!item.text && !draft && (
              <p className="muted">{localize('com_ceo_checkins_no_answer')}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnswerCard({ group }: { group: Group }) {
  const localize = useLocalize();
  const rows = group.rows;
  return (
    <section className="tbw" aria-label={group.question.text}>
      <div className="tt">
        <b>
          “<Txt value={group.question} />”
        </b>
      </div>
      <ul className="answers">
        {rows.map((row) => (
          <li key={row.head.id} className={cn('ans', !row.text && 'miss')}>
            <span className={cn('av', row.tone)} aria-hidden="true">
              {initials(row.head.name)}
            </span>
            <div className="rowb">
              <b>{row.head.name}</b>{' '}
              <span className="muted sm2">
                · {row.head.role}
                {row.at && ` · ${answeredAt(row.at)}`}
                {row.voice && ` · ${localize('com_ceo_checkins_voice')}`}
              </span>
              {row.text ? (
                <p>{row.text}</p>
              ) : (
                <p className="muted">{localize('com_ceo_checkins_no_answer')}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddHead({ companyId }: { companyId: string }) {
  const localize = useLocalize();
  const create = useStrategyHeadCreateMutation(companyId);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const reset = () => {
    setOpen(false);
    setName('');
    setRole('');
  };
  if (!open)
    return (
      <Btn small icon={Plus} onClick={() => setOpen(true)}>
        {localize('com_ceo_checkins_add_head')}
      </Btn>
    );
  return (
    <form
      className="col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim() || !role.trim()) return;
        create.mutate({ name: name.trim(), role: role.trim() }, { onSuccess: reset });
      }}
    >
      <label className="sm2" htmlFor="ceo-head-name">
        {localize('com_ceo_checkins_head_name')}
      </label>
      <input
        id="ceo-head-name"
        className="field"
        value={name}
        maxLength={160}
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
      />
      <label className="sm2" htmlFor="ceo-head-role">
        {localize('com_ceo_checkins_head_role')}
      </label>
      <input
        id="ceo-head-role"
        className="field"
        value={role}
        maxLength={160}
        autoComplete="off"
        onChange={(event) => setRole(event.target.value)}
      />
      {create.isError && (
        <p role="alert" className="err">
          {localize('com_strategy_state_error')}
        </p>
      )}
      <div className="row">
        <Btn primary type="submit" disabled={create.isLoading || !name.trim() || !role.trim()}>
          {localize('com_ceo_save')}
        </Btn>
        <Btn onClick={reset}>{localize('com_ceo_cancel')}</Btn>
      </div>
    </form>
  );
}

export default function CheckInsPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const query = useStrategyOverviewQuery(companyId);
  const open = useStrategyRoundOpenMutation(companyId ?? '');
  const close = useStrategyRoundCloseMutation(companyId ?? '');
  const create = useStrategyRoundCreateMutation(companyId ?? '');
  const overview = query.data;
  const heads = overview?.heads.items ?? [];
  const activeHeads = heads.filter((head) => head.active);
  const round = overview?.round ?? null;
  const answers = overview?.answers.items ?? [];
  const boss = user?.name?.trim() || localize('com_ceo_checkins_boss');
  const defaults = defaultQuestionKeys.map((key) => localize(key, { 0: boss }));
  const next = nextRoundWindow();
  const canAskNew =
    activeHeads.length > 0 && (!round || (round.status === 'closed' && round.weekOf < next.weekOf));

  /** Starts next week's round as a draft, reusing each person's questions from the last round. */
  const askThisWeek = () => {
    if (!companyId) return;
    const questions = activeHeads.map((person) => {
      const previous = round?.questions.find((set) => set.headId === person.id)?.items ?? [];
      const texts = previous.length ? previous.map((item) => item.text.text) : defaults;
      return { headId: person.id, items: texts.map((text) => ({ id: newId(), text })) };
    });
    create.mutate({ weekOf: next.weekOf, closesAt: next.closesAt, questions });
  };

  const roundPill = round && (
    <Pill tone={round.status === 'open' ? 'blue' : 'neutral'}>
      {round.status === 'open'
        ? localize('com_ceo_checkins_pill_open', {
            0: round.questions.length,
            1: localize(weekdayKey(round.closesAt)),
            2: formatTime(round.closesAt),
          })
        : localize(
            round.status === 'draft'
              ? 'com_ceo_checkins_pill_draft'
              : 'com_ceo_checkins_pill_closed',
            { 0: formatShortDay(round.weekOf) },
          )}
    </Pill>
  );
  /** One next step for the round: start this week's, send a draft, or close an open one. */
  let action: ReactNode = null;
  if (companyId && canAskNew) {
    action = (
      <Btn primary small icon={Send} disabled={create.isLoading} onClick={askThisWeek}>
        {localize('com_ceo_checkins_new')}
      </Btn>
    );
  } else if (companyId && round?.status === 'draft') {
    action = (
      <Btn
        primary
        small
        icon={Send}
        disabled={open.isLoading}
        onClick={() => open.mutate(round.id)}
      >
        {localize('com_ceo_checkins_open')}
      </Btn>
    );
  } else if (companyId && round?.status === 'open') {
    action = (
      <Btn small disabled={close.isLoading} onClick={() => close.mutate(round.id)}>
        {localize('com_ceo_checkins_close')}
      </Btn>
    );
  }

  const header = (
    <PageHead
      title={localize('com_strategy_nav_check_ins')}
      icon={MessageSquare}
      group={localize('com_ceo_strategy_year', { 0: strategyYear(overview) })}
      actions={
        <>
          {roundPill}
          {action}
        </>
      }
    />
  );
  if (query.isLoading || !companyId || !overview)
    return (
      <>
        {header}
        <Page>
          {query.isError ? (
            <StateBox kind="error" onRetry={() => query.refetch()} />
          ) : (
            <StateBox kind="loading" />
          )}
        </Page>
      </>
    );

  const roundAnswers = round ? answers.filter((answer) => answer.roundId === round.id) : [];
  const answered = new Set(roundAnswers.map((answer) => answer.headId)).size;
  const groups = round ? groupAnswers(round, heads, answers) : [];
  /** Shared questions read best side by side (the mockup); questions of one's own, per person. */
  const shared = groups.some((group) => group.rows.length > 1);
  const people = round && !shared ? groupByPerson(round, heads, answers) : [];
  const perPerson = Math.max(0, ...people.map((person) => person.items.length));
  const summary = round && overview.summary?.roundId === round.id ? overview.summary : null;
  const questions: StrategyText[] = groups.length
    ? groups.map((group) => group.question)
    : defaults.map((text) => ({ text, numbers: [] }));
  const failed = open.isError || close.isError || create.isError;

  return (
    <>
      {header}
      <div className="split stackm">
        <Page>
          {failed && (
            <p role="alert" className="err">
              {localize('com_strategy_state_error')}
            </p>
          )}
          {!round && (
            <StateBox kind="empty">
              {localize(heads.length ? 'com_ceo_checkins_empty' : 'com_ceo_checkins_no_heads')}
            </StateBox>
          )}
          {round?.status === 'draft' && (
            <Callout tone="blue">
              {localize('com_ceo_checkins_draft_note', { 0: formatShortDay(round.weekOf) })}
            </Callout>
          )}
          {round && summary && (
            <SummaryCard
              overview={overview}
              summary={summary}
              round={round}
              answered={answered}
              asked={round.questions.length}
              companyId={companyId}
            />
          )}
          {round && !summary && round.status !== 'draft' && (
            <Callout tone="blue">
              {localize('com_ceo_checkins_summary_pending', {
                0: answered,
                1: round.questions.length,
              })}
            </Callout>
          )}
          {round?.status !== 'draft' &&
            shared &&
            groups.map((group) => <AnswerCard key={group.key} group={group} />)}
          {people.map((person) => (
            <PersonCard key={person.head.id} person={person} draft={round?.status === 'draft'} />
          ))}
        </Page>
        <aside className="pn side" aria-label={localize('com_ceo_checkins_side')}>
          {people.length > 0 ? (
            <>
              <h2 className="h145">
                {localize('com_ceo_checkins_questions_title', { 0: perPerson })}
              </h2>
              <p className="sm2">{localize('com_ceo_checkins_per_person', { 0: perPerson })}</p>
            </>
          ) : (
            <>
              <h2 className="h145">
                {localize('com_ceo_checkins_questions_title', { 0: questions.length })}
              </h2>
              <ol className="qql">
                {questions.map((question, index) => (
                  <li key={index}>
                    {index + 1}. <Txt value={question} />
                  </li>
                ))}
              </ol>
            </>
          )}
          <p className="muted sm2">{localize('com_ceo_checkins_note_phone')}</p>
          <p className="muted sm2">{localize('com_ceo_checkins_note_link')}</p>
          <div className="hr" />
          <h2 className="h145">
            {localize('com_strategy_heads_title')} ({activeHeads.length})
          </h2>
          {heads.length > 0 && (
            <ul className="heads">
              {heads.map((item) => (
                <li key={item.id}>
                  <div className="who">
                    <span className={cn('av', toneOf(heads, item.id))} aria-hidden="true">
                      {initials(item.name)}
                    </span>
                    <span className="nm">
                      <b>{item.name}</b> <span className="muted">· {item.role}</span>
                    </span>
                    {!item.active && <Label>{localize('com_strategy_archived')}</Label>}
                  </div>
                  <HeadLink companyId={companyId} head={item} />
                </li>
              ))}
            </ul>
          )}
          <AddHead companyId={companyId} />
        </aside>
      </div>
    </>
  );
}
