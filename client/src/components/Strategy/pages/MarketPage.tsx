import { useState } from 'react';
import { Globe } from 'lucide-react';
import type { StrategyRecord } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import type { Tone } from '../ui';
import {
  Btn,
  Label,
  Page,
  PageHead,
  ProvenanceLabel,
  Q,
  Sources,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import { formatDay, formatShortDay, formatPaddedMonth } from '../format';
import { useStrategyOverviewQuery } from '~/data-provider/Strategy';
import { EvidencePanel, provenancesIn } from '../blocks';
import { useAdvisor } from '../Advisor';
import { useLocalize } from '~/hooks';
import { Ico } from '../icons';
import { cn } from '~/utils';

type Market = StrategyRecord<'market'>;
type TierKey = keyof Market['tiers'];
type Customer = Market['targetCustomers'][number];
type Loss = Market['lossLog'][number];

const tierRows: { key: TierKey; label: TranslationKeys }[] = [
  { key: 'total', label: 'com_ceo_market_tier_total' },
  { key: 'reachable', label: 'com_ceo_market_tier_reachable' },
  { key: 'winnable_this_year', label: 'com_ceo_market_tier_winnable' },
];

const customerView: Record<Customer['status'], { tone: Tone; key: TranslationKeys }> = {
  target: { tone: 'neutral', key: 'com_ceo_market_status_target' },
  contacted: { tone: 'amber', key: 'com_ceo_market_status_contacted' },
  won: { tone: 'green', key: 'com_ceo_market_status_won' },
  lost: { tone: 'red', key: 'com_ceo_market_status_lost' },
};

/** Coloured text for a table cell, as the mockup marks wins and losses. */
const toneText: Record<string, string | undefined> = { green: 'grn', amber: 'amb', red: 'red' };

function lossProvenances(loss: Loss) {
  return provenancesIn(loss);
}

function marketProvenances(market?: Market | null) {
  if (!market) return [];
  return [
    ...tierRows.flatMap(({ key }) => {
      const tier = market.tiers[key];
      return tier ? [tier.provenance, ...provenancesOf(tier.note)] : [];
    }),
    ...provenancesIn(market.targetCustomers),
    ...market.lossLog.flatMap(lossProvenances),
    ...provenancesIn(market.evidence),
  ];
}

export default function MarketPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const query = useStrategyOverviewQuery(companyId);
  const market = query.data?.market ?? null;
  const sources = useSources(companyId, webSourceIds(marketProvenances(market)));
  const [panel, setPanel] = useState(true);
  const year = strategyYear(query.data);
  const ask = () => advisor.open(localize('com_ceo_market_ask'));
  const head = (
    <PageHead
      title={localize('com_strategy_nav_market')}
      icon={Globe}
      group={localize('com_ceo_strategy_year', { 0: year })}
      actions={
        companyId && (
          <>
            {!panel && (
              <Btn small onClick={() => setPanel(true)}>
                <Ico n="book" size="xs" />
                {localize('com_ceo_market_counting')}
              </Btn>
            )}
            <Btn small disabled={!advisor.ready} onClick={ask}>
              <Ico n="ai" size="xs" />
              {localize('com_strategy_ask_advisor')}
            </Btn>
          </>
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
  if (!market)
    return (
      <>
        {head}
        <Page>
          <StateBox kind="empty">{localize('com_strategy_empty_market')}</StateBox>
        </Page>
      </>
    );

  const customers = market.targetCustomers;
  const losses = [...market.lossLog].sort((a, b) => b.lostAt.localeCompare(a.lostAt));
  const countOf = (status: Customer['status']) =>
    customers.filter((customer) => customer.status === status).length;
  const col = (key: TranslationKeys) => localize(key);
  /** The mockup's richer tables, once the seed or the advisor has filled who meets whom and when. */
  const rich = customers.some((customer) => customer.ownerName || customer.size);
  const richLosses = losses.some((loss) => loss.competitor || loss.lesson);
  const tierTitle = { text: localize('com_ceo_market_tiers_title', { 0: year }), numbers: [] };

  return (
    <>
      {head}
      <div className="split">
        <Page>
          <section className="tbw">
            <div className="tt">
              <Ico n="flag" size="sm" />
              <b>
                {market.targetTitle ? (
                  <Txt value={market.targetTitle} sources={sources} />
                ) : (
                  localize('com_ceo_market_targets_title')
                )}
              </b>
              <span className="grow" />
              <span className="muted sm2">
                {market.targetNote ? (
                  <Txt value={market.targetNote} sources={sources} />
                ) : (
                  localize('com_ceo_market_targets_meta', {
                    0: customers.length,
                    1: countOf('contacted'),
                    2: countOf('won'),
                  })
                )}
              </span>
            </div>
            {customers.length === 0 && (
              <p className="pad14 muted">{localize('com_ceo_market_targets_empty')}</p>
            )}
            {customers.length > 0 && rich && (
              <table className="tb2 stack">
                <thead>
                  <tr>
                    <th scope="col">{col('com_ceo_market_col_project')}</th>
                    <th scope="col" className="r">
                      {col('com_ceo_market_col_units')}
                    </th>
                    <th scope="col">{col('com_ceo_market_col_handover')}</th>
                    <th scope="col">{col('com_ceo_market_col_distance')}</th>
                    <th scope="col">{col('com_ceo_market_col_incumbent')}</th>
                    <th scope="col">{col('com_ceo_market_col_who_meets')}</th>
                    <th scope="col">{col('com_ceo_market_col_meet')}</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id} className={cn(customer.muted && 'muted')}>
                      <td data-l={col('com_ceo_market_col_project')}>
                        {customer.muted ? customer.name : <b className="fw5">{customer.name}</b>}
                      </td>
                      <td className="r" data-l={col('com_ceo_market_col_units')}>
                        {customer.size ? <Q quantity={customer.size} sources={sources} /> : '—'}
                      </td>
                      <td data-l={col('com_ceo_market_col_handover')}>
                        <Txt value={customer.handover} sources={sources} />
                      </td>
                      <td data-l={col('com_ceo_market_col_distance')}>
                        <Txt value={customer.distance} sources={sources} />
                      </td>
                      <td
                        className={cn(!customer.muted && toneText[customer.incumbent?.tone ?? ''])}
                        data-l={col('com_ceo_market_col_incumbent')}
                      >
                        <Txt value={customer.incumbent?.text} sources={sources} />
                      </td>
                      <td data-l={col('com_ceo_market_col_who_meets')}>{customer.ownerName}</td>
                      <td data-l={col('com_ceo_market_col_meet')}>
                        {customer.meetOn &&
                          (customer.muted
                            ? localize('com_ceo_market_before', {
                                0: formatShortDay(customer.meetOn),
                              })
                            : formatShortDay(customer.meetOn))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {customers.length > 0 && !rich && (
              <table className="tb2 stack">
                <thead>
                  <tr>
                    <th scope="col">{col('com_ceo_market_col_name')}</th>
                    <th scope="col">{col('com_ceo_market_col_segment')}</th>
                    <th scope="col">{col('com_ceo_market_col_why')}</th>
                    <th scope="col">{col('com_ceo_market_col_status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => {
                    const view = customerView[customer.status] ?? customerView.target;
                    return (
                      <tr key={customer.id}>
                        <td data-l={col('com_ceo_market_col_name')}>
                          <b className="fw5">{customer.name}</b>
                        </td>
                        <td data-l={col('com_ceo_market_col_segment')}>{customer.segment}</td>
                        <td data-l={col('com_ceo_market_col_why')}>
                          <Txt value={customer.why} sources={sources} />
                        </td>
                        <td data-l={col('com_ceo_market_col_status')}>
                          <Label tone={view.tone}>{localize(view.key)}</Label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="bft pad814">
              <Sources
                provenances={customers.flatMap((customer) => provenancesIn(customer))}
                sources={sources}
              />
              <span className="sp" />
              {market.targetFooter && (
                <span className="muted sm2">
                  <Txt value={market.targetFooter} sources={sources} />
                </span>
              )}
            </div>
          </section>

          <section className="tbw">
            <div className="tt">
              <Ico n="scale" size="sm" />
              <b>
                {localize(
                  richLosses ? 'com_ceo_market_losses_recent' : 'com_ceo_market_losses_title',
                )}
              </b>
              <span className="grow" />
              <span className="muted sm2">
                {market.lossNote ? (
                  <Txt value={market.lossNote} sources={sources} />
                ) : (
                  localize('com_ceo_market_losses_meta', { 0: losses.length })
                )}
              </span>
            </div>
            {losses.length === 0 && (
              <p className="pad14 muted">{localize('com_ceo_market_losses_empty')}</p>
            )}
            {losses.length > 0 && richLosses && (
              <table className="tb2 stack">
                <thead>
                  <tr>
                    <th scope="col">{col('com_ceo_market_col_quote')}</th>
                    <th scope="col">{col('com_ceo_market_col_month')}</th>
                    <th scope="col">{col('com_ceo_market_col_lost_to')}</th>
                    <th scope="col">{col('com_ceo_market_col_gap')}</th>
                    <th scope="col">{col('com_ceo_market_col_why_lost')}</th>
                    <th scope="col">{col('com_ceo_market_col_lesson')}</th>
                  </tr>
                </thead>
                <tbody>
                  {losses.map((loss) => (
                    <tr key={loss.id}>
                      <td data-l={col('com_ceo_market_col_quote')}>{loss.customer}</td>
                      <td data-l={col('com_ceo_market_col_month')}>
                        {formatPaddedMonth(loss.lostAt)}
                      </td>
                      <td data-l={col('com_ceo_market_col_lost_to')}>{loss.competitor}</td>
                      <td
                        className={cn(toneText[loss.gap?.tone ?? ''])}
                        data-l={col('com_ceo_market_col_gap')}
                      >
                        <Txt value={loss.gap?.text} sources={sources} />
                      </td>
                      <td data-l={col('com_ceo_market_col_why_lost')}>
                        <Txt value={loss.reason} sources={sources} />
                      </td>
                      <td data-l={col('com_ceo_market_col_lesson')}>
                        <Txt value={loss.lesson} sources={sources} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {losses.length > 0 && !richLosses && (
              <table className="tb2 stack">
                <thead>
                  <tr>
                    <th scope="col">{col('com_ceo_market_col_customer')}</th>
                    <th scope="col">{col('com_ceo_market_col_lost_at')}</th>
                    <th scope="col">{col('com_ceo_market_col_reason')}</th>
                    <th scope="col" className="r">
                      {col('com_ceo_market_col_amount')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {losses.map((loss) => (
                    <tr key={loss.id}>
                      <td data-l={col('com_ceo_market_col_customer')}>{loss.customer}</td>
                      <td data-l={col('com_ceo_market_col_lost_at')}>{formatDay(loss.lostAt)}</td>
                      <td data-l={col('com_ceo_market_col_reason')}>
                        <Txt value={loss.reason} sources={sources} />
                      </td>
                      <td className="r" data-l={col('com_ceo_market_col_amount')}>
                        {loss.amount ? <Q quantity={loss.amount} sources={sources} /> : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="bft pad814">
              <Sources provenances={losses.flatMap(lossProvenances)} sources={sources} />
              <span className="sp" />
              {market.lossFooter && (
                <span className="muted sm2">
                  <Txt value={market.lossFooter} sources={sources} />
                </span>
              )}
            </div>
          </section>
        </Page>

        {panel && !advisor.panel.open && market.evidence && (
          <EvidencePanel
            crumb={tierTitle}
            evidence={market.evidence}
            sources={sources}
            market
            onClose={() => setPanel(false)}
          />
        )}
        {panel && !advisor.panel.open && !market.evidence && (
          <aside className="pn aside wide" aria-label={localize('com_ceo_market_counting')}>
            <div className="ptab">
              <span className="row muted sm2">
                <Ico n="book" size="sm" />
                {localize('com_ceo_market_evidence')}
                <Ico n="cr" size="xs" />
                <span className="ink">{localize('com_ceo_market_tiers_title', { 0: year })}</span>
              </span>
              <span className="grow" />
              <Btn
                ghost
                small
                className="ic"
                aria-label={localize('com_ceo_close_assistant')}
                onClick={() => setPanel(false)}
              >
                <Ico n="x" size="xs" />
              </Btn>
            </div>
            <div className="pnbody">
              <div>
                <h2 className="h18">{localize('com_ceo_market_counting')}</h2>
                <p className="muted sm2">{localize('com_ceo_market_counting_note')}</p>
              </div>
              <div className="evs">
                <h4>
                  <Ico n="sheet" size="xs" />
                  {localize('com_ceo_market_facts')}
                </h4>
                <div>
                  {tierRows.map(({ key, label }) => {
                    const tier = market.tiers[key];
                    return (
                      <div key={key} className="evr">
                        <span className="k2">
                          {localize(label)}
                          <small>
                            {tier ? (
                              <>
                                {localize('com_ceo_market_year', { 0: tier.year })} ·{' '}
                                <Txt value={tier.note} sources={sources} />
                              </>
                            ) : (
                              localize('com_ceo_market_no_number')
                            )}
                          </small>
                        </span>
                        <span className="v2">
                          {tier ? <Q quantity={tier} sources={sources} /> : '—'}
                        </span>
                        {tier ? (
                          <ProvenanceLabel provenance={tier.provenance} sources={sources} />
                        ) : (
                          <span className="src none">{localize('com_ceo_market_no_number')}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="hist">
                <span>
                  <b className="fw5">
                    {localize('com_ceo_market_updated', { 0: formatShortDay(market.updatedAt) })}
                  </b>
                </span>
              </div>
              <div className="row">
                <Btn small disabled={!advisor.ready} onClick={ask}>
                  <Ico n="ai" size="xs" />
                  {localize('com_strategy_ask_advisor')}
                </Btn>
              </div>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
