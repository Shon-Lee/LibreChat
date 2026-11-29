import { useNavigate } from 'react-router-dom';
import { Check, RefreshCw } from 'lucide-react';
import type { StrategyOverview, StrategyRecord } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import {
  useStrategyOverviewQuery,
  useStrategyTodayItemMutation,
  useStrategyWebsiteRefreshMutation,
} from '~/data-provider/Strategy';
import {
  Btn,
  Callout,
  Label,
  Page,
  PageHead,
  Q,
  Sources,
  StateBox,
  Txt,
  provenancesOf,
  useSources,
  webSourceIds,
} from '../ui';
import {
  honorific,
  formatDay,
  plainText,
  capitalize,
  businessDay,
  formatShortDay,
} from '../format';
import { useAuthContext, useLocalize } from '~/hooks';
import { STRATEGY_BASE } from '../shared';
import { useAdvisor } from '../Advisor';
import { Ico } from '../icons';

type TodayItem = StrategyRecord<'today'>['items'][number];

const refPage: Record<TodayItem['ref']['kind'], string> = {
  claim: 'claims',
  goal: 'one-page',
  options: 'options',
  if_then: 'if-then',
  round: 'check-ins',
  notebook: 'notebook',
  strategy: 'one-page',
};

const websiteKeys: Record<string, TranslationKeys> = {
  pending: 'com_strategy_website_pending',
  ready: 'com_strategy_website_ready',
  failed: 'com_strategy_website_failed',
  not_requested: 'com_strategy_website_not_requested',
};

/** Money-like units read as the mockup's "Tiền" tile. */
const MONEY_UNIT = /đồng|vnd|usd|\$|tỷ|triệu|nghìn/i;

function itemProvenances(item: TodayItem) {
  return [
    ...provenancesOf(item.title),
    ...provenancesOf(item.recommendation.note),
    ...provenancesOf(item.recommendation.why),
    ...(item.recommendation.cost ? [item.recommendation.cost.provenance] : []),
  ];
}

/** The item's headline as one plain line, for the advisor prompt. */
function plainTitle(item: TodayItem): string {
  return plainText(item.title);
}

/** The two status tiles of the mockup that come from the rest of the plan. */
function planTiles(overview: StrategyOverview) {
  const heads = overview.heads.items.filter((head) => head.active);
  const answered = new Set(overview.answers.items.map((answer) => answer.headId));
  const missing = heads.filter((head) => !answered.has(head.id)).map((head) => head.name);
  const open = overview.claims.items.filter(
    (claim) => claim.verdict === 'unchecked' || claim.verdict === 'insufficient',
  ).length;
  /** What the week's summary says only the owner can unblock. */
  const blocked = overview.summary?.ownerDecisions.length ?? 0;
  return {
    asked: heads.length,
    answered: answered.size,
    missing,
    open,
    blocked,
    round: overview.round,
  };
}

export default function TodayPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const advisor = useAdvisor();
  const { user } = useAuthContext();
  const query = useStrategyOverviewQuery(companyId);
  const mutation = useStrategyTodayItemMutation(companyId ?? '');
  const refreshWebsite = useStrategyWebsiteRefreshMutation(companyId ?? '');
  const board = query.data?.today;
  const items = board?.items ?? [];
  const sources = useSources(
    companyId,
    webSourceIds([
      ...items.flatMap(itemProvenances),
      ...(board?.keyNumbers ?? []).map((entry) => entry.quantity.provenance),
    ]),
  );
  const head = <PageHead title={localize('com_strategy_nav_today')} showDate />;
  if (query.isLoading || !companyId)
    return (
      <>
        {head}
        <Page home>
          <StateBox kind="loading" />
        </Page>
      </>
    );
  if (query.isError || !query.data)
    return (
      <>
        {head}
        <Page home>
          <StateBox kind="error" onRetry={() => query.refetch()} />
        </Page>
      </>
    );
  const overview = query.data;
  const company = overview.company;
  const openItems = items.filter((item) => item.status === 'open');
  const name = user?.name?.trim();
  const tiles = planTiles(overview);
  const money = board?.keyNumbers.find((entry) => MONEY_UNIT.test(entry.quantity.unit));
  const firstNumber = money ?? board?.keyNumbers[0];
  const setStatus = (item: TodayItem, status: 'done' | 'dismissed') =>
    board && mutation.mutate({ boardId: board.id, itemId: item.id, status });
  return (
    <>
      {head}
      <Page home>
        <div className="hello">
          {name ? localize('com_ceo_greeting_named', { 0: name }) : localize('com_ceo_greeting')}{' '}
          {openItems.length
            ? localize('com_ceo_today_count', { 0: openItems.length })
            : localize('com_ceo_today_none')}
        </div>
        {board && board.date !== businessDay() && (
          <div className="muted sm2">
            {localize('com_ceo_board_of', { 0: formatDay(board.date) })}
          </div>
        )}
        {company.websiteUrl && company.websiteFetch !== 'ready' && (
          <Callout tone="blue">
            {localize(websiteKeys[company.websiteFetch] ?? websiteKeys.not_requested)}{' '}
            <Btn
              small
              icon={RefreshCw}
              onClick={() => refreshWebsite.mutate()}
              disabled={refreshWebsite.isLoading}
            >
              {localize('com_strategy_website_refresh')}
            </Btn>
          </Callout>
        )}
        {items.length === 0 && (
          <StateBox kind="empty">{localize('com_strategy_empty_today')}</StateBox>
        )}
        {items.map((item, index) => {
          const closed = item.status !== 'open';
          const target = refPage[item.ref.kind];
          const cost = item.recommendation.cost;
          return (
            <article key={item.id} className="adv">
              {closed ? (
                <div className="an done" aria-hidden="true">
                  {item.status === 'done' ? <Check width={15} height={15} /> : index + 1}
                </div>
              ) : (
                <button
                  type="button"
                  className="an"
                  title={localize('com_ceo_mark_done')}
                  aria-label={`${localize('com_ceo_mark_done')}: ${index + 1}`}
                  onClick={() => setStatus(item, 'done')}
                >
                  <span className="n">{index + 1}</span>
                  <Check className="ck" width={15} height={15} aria-hidden="true" />
                </button>
              )}
              <div className="grow">
                <h2 className="aq">
                  <Txt value={item.title} sources={sources} />
                </h2>
                <div className="aw">
                  <b>{localize('com_ceo_should_do')}</b>{' '}
                  <Txt value={item.recommendation.note} sources={sources} />
                </div>
                <div className="am2">
                  {item.recommendation.why ? (
                    <Txt value={item.recommendation.why} sources={sources} />
                  ) : (
                    <>
                      {localize('com_ceo_who_by', {
                        0: item.recommendation.who,
                        1: formatShortDay(item.recommendation.deadline),
                      })}
                      {cost && cost.value === 0 && ` · ${localize('com_ceo_free')}`}
                      {cost && cost.value !== 0 && (
                        <>
                          {' · '}
                          {localize('com_ceo_cost')} <Q quantity={cost} sources={sources} />
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="ab">
                {closed ? (
                  <Label tone={item.status === 'done' ? 'green' : 'neutral'}>
                    {localize(item.status === 'done' ? 'com_ceo_done' : 'com_ceo_later')}
                  </Label>
                ) : (
                  <>
                    <Btn
                      primary
                      small
                      onClick={() =>
                        target
                          ? navigate(`${STRATEGY_BASE}/${target}`)
                          : advisor.open(localize('com_ceo_help_with', { 0: item.actionLabel }))
                      }
                    >
                      {item.actionLabel}
                    </Btn>
                    {item.secondary === 'later' ? (
                      <Btn small onClick={() => setStatus(item, 'dismissed')}>
                        {localize('com_ceo_later')}
                      </Btn>
                    ) : (
                      <Btn
                        small
                        disabled={!advisor.ready}
                        onClick={() =>
                          advisor.open(localize('com_ceo_help_with', { 0: plainTitle(item) }))
                        }
                      >
                        {localize('com_ceo_ask_more')}
                      </Btn>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
        <div className="g3 tight">
          {firstNumber && (
            <div className="card pad tile3">
              <div className="wsec">
                <Ico n="money" size="sm" />
                {firstNumber.label}
              </div>
              <div>
                <span className="big t24">
                  <Q quantity={firstNumber.quantity} sources={sources} />
                </span>
              </div>
              <div className="muted sm2">
                {firstNumber.note ? (
                  <Txt value={firstNumber.note} sources={sources} />
                ) : (
                  <Sources provenances={[firstNumber.quantity.provenance]} sources={sources} />
                )}
              </div>
            </div>
          )}
          {tiles.round && tiles.asked > 0 && (
            <button
              type="button"
              className="card pad tile3 hit"
              onClick={() => navigate(`${STRATEGY_BASE}/check-ins`)}
            >
              <div className="wsec">
                <Ico n="chat" size="sm" />
                {localize('com_ceo_tile_checkins')}
              </div>
              <div>
                <span className="big t24">
                  {tiles.answered}/{tiles.asked}
                </span>
              </div>
              <div className="muted sm2">
                {tiles.missing.length
                  ? capitalize(
                      localize('com_ceo_tile_checkins_missing', { 0: tiles.missing.join(', ') }),
                    )
                  : localize('com_ceo_tile_checkins_all')}
                {tiles.blocked > 0 &&
                  ` · ${localize('com_ceo_tile_checkins_blocked', {
                    0: tiles.blocked,
                    1: honorific(user?.name),
                  })}`}
              </div>
            </button>
          )}
          <button
            type="button"
            className="card pad tile3 hit"
            onClick={() => navigate(`${STRATEGY_BASE}/claims`)}
          >
            <div className="wsec">
              <Ico n="flag" size="sm" />
              {localize('com_ceo_tile_claims')}
            </div>
            <div>
              <span className="big t24">{tiles.open}</span>
            </div>
            <div className="muted sm2">{localize('com_ceo_tile_claims_note')}</div>
          </button>
        </div>
      </Page>
    </>
  );
}
