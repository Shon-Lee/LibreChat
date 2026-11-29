import { useState } from 'react';
import { Flag, MessageSquare, Plus } from 'lucide-react';
import type { StrategyRecord } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import type { Tone } from '../ui';
import {
  Block,
  Btn,
  Callout,
  Label,
  Page,
  PageHead,
  ProvenanceLabel,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import {
  useStrategyOverviewQuery,
  useStrategyResourceCreateMutation,
} from '~/data-provider/Strategy';
import { useAdvisor } from '../Advisor';
import { plainText } from '../format';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

type Claim = StrategyRecord<'claim'>;

export const verdictView: Record<Claim['verdict'], { tone: Tone; key: TranslationKeys }> = {
  true: { tone: 'green', key: 'com_ceo_verdict_true' },
  false: { tone: 'red', key: 'com_ceo_verdict_false' },
  insufficient: { tone: 'amber', key: 'com_ceo_verdict_insufficient' },
  unchecked: { tone: 'red', key: 'com_ceo_verdict_unchecked' },
};

function claimProvenances(claim: Claim) {
  return [
    ...claim.evidence.flatMap((e) => [e.provenance, ...provenancesOf(e.text)]),
    ...provenancesOf(claim.note),
    ...provenancesOf(claim.cheapCheck),
    ...provenancesOf(claim.doNow),
    ...provenancesOf(claim.hedge),
    ...provenancesOf(claim.label?.text),
  ];
}

/** The verdict chip: the case's own wording when the advisor gave one, else the bare verdict. */
function Verdict({ claim, sources }: { claim: Claim; sources: ReturnType<typeof useSources> }) {
  const localize = useLocalize();
  if (claim.label)
    return (
      <Label tone={claim.label.tone}>
        <Txt value={claim.label.text} sources={sources} />
      </Label>
    );
  const view = verdictView[claim.verdict];
  return <Label tone={view.tone}>{localize(view.key)}</Label>;
}

function AddClaim({ companyId, onDone }: { companyId: string; onDone: () => void }) {
  const localize = useLocalize();
  const create = useStrategyResourceCreateMutation(companyId, 'claims');
  const [text, setText] = useState('');
  return (
    <form
      className="card pad"
      onSubmit={(event) => {
        event.preventDefault();
        const value = text.trim();
        if (!value) return;
        create.mutate(
          { text: value, saidAt: new Date().toISOString() },
          { onSuccess: () => onDone() },
        );
      }}
    >
      <label className="sm2 b" htmlFor="ceo-new-claim">
        {localize('com_ceo_claim_new_label')}
      </label>
      <textarea
        id="ceo-new-claim"
        className="field"
        value={text}
        maxLength={4000}
        onChange={(event) => setText(event.target.value)}
        placeholder={localize('com_ceo_claim_new_placeholder')}
      />
      {create.isError && (
        <p role="alert" className="err">
          {localize('com_strategy_state_error')}
        </p>
      )}
      <div className="row">
        <Btn primary small type="submit" disabled={create.isLoading || !text.trim()}>
          {localize('com_ceo_save')}
        </Btn>
        <Btn small onClick={onDone}>
          {localize('com_ceo_cancel')}
        </Btn>
      </div>
    </form>
  );
}

export default function ClaimsPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const advisor = useAdvisor();
  const query = useStrategyOverviewQuery(companyId);
  const claims = query.data?.claims.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const sources = useSources(companyId, webSourceIds(claims.flatMap(claimProvenances)));
  /** Opens on the first claim nobody has checked yet, as the mockup does. */
  const selected =
    claims.find((claim) => claim.id === selectedId) ??
    claims.find((claim) => claim.verdict === 'unchecked') ??
    claims[0];
  const head = (
    <PageHead
      title={localize('com_strategy_nav_claims')}
      icon={Flag}
      group={localize('com_ceo_strategy_year', { 0: strategyYear(query.data) })}
      count={claims.length || undefined}
      actions={
        companyId && (
          <Btn primary small icon={Plus} onClick={() => setAdding(true)}>
            {localize('com_ceo_claim_add')}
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
  return (
    <>
      {head}
      <div className="split">
        <Page>
          <Callout tone="blue">
            <b>{localize('com_ceo_claims_banner_title')}</b>{' '}
            {localize('com_ceo_claims_banner_body')}
          </Callout>
          {adding && <AddClaim companyId={companyId} onDone={() => setAdding(false)} />}
          {claims.length === 0 ? (
            <StateBox kind="empty">{localize('com_strategy_empty_claims')}</StateBox>
          ) : (
            <div className="tbw">
              <table className="tb2 stack claims">
                <thead>
                  <tr>
                    <th>{localize('com_ceo_col_owner_said')}</th>
                    <th>{localize('com_ceo_col_evidence')}</th>
                    <th>{localize('com_ceo_col_verdict')}</th>
                    <th>{localize('com_ceo_col_cheap_check')}</th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((claim) => {
                    const first = claim.evidence[0];
                    return (
                      <tr
                        key={claim.id}
                        className={cn('click', selected?.id === claim.id && 'sel')}
                        tabIndex={0}
                        aria-selected={selected?.id === claim.id}
                        onClick={() => setSelectedId(claim.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(claim.id);
                          }
                        }}
                      >
                        <td data-l={localize('com_ceo_col_owner_said')}>
                          <b className="fw5">“{claim.text.text}”</b>
                        </td>
                        <td data-l={localize('com_ceo_col_evidence')}>
                          {first ? (
                            <Txt value={first.text} sources={sources} />
                          ) : (
                            <span className="muted">{localize('com_ceo_none_yet')}</span>
                          )}
                        </td>
                        <td data-l={localize('com_ceo_col_verdict')}>
                          <Verdict claim={claim} sources={sources} />
                        </td>
                        <td data-l={localize('com_ceo_col_cheap_check')}>
                          <Txt value={claim.cheapCheck} sources={sources} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Page>
        {/* The advisor panel takes the right column when open, as in the mockup. */}
        {selected && !advisor.panel.open && (
          <aside className="pn aside" aria-label={localize('com_ceo_claim_detail')}>
            <div className="ptab">
              <b className="ptt">“{selected.text.text}”</b>
            </div>
            <div className="pnbody">
              <Block label={localize('com_ceo_block_straight')}>
                <Txt value={selected.note} sources={sources} />
              </Block>
              <Block label={localize('com_ceo_block_do_now')} highlight>
                <Txt value={selected.doNow ?? selected.cheapCheck} sources={sources} />
              </Block>
              {selected.hedge && (
                <Block label={localize('com_ceo_block_hedge')}>
                  <Txt value={selected.hedge} sources={sources} />
                </Block>
              )}
              {selected.evidence.length > 1 && (
                <Block label={localize('com_ceo_block_evidence')}>
                  <ul className="ul evl">
                    {selected.evidence.map((evidence, index) => (
                      <li key={index}>
                        <span>
                          <Txt value={evidence.text} sources={sources} />{' '}
                          <ProvenanceLabel provenance={evidence.provenance} sources={sources} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </Block>
              )}
              <div className="hr" />
              <div className="row">
                {selected.assignee && (
                  <Btn
                    primary
                    small
                    disabled={!advisor.ready}
                    onClick={() =>
                      advisor.open(
                        localize('com_ceo_claim_assign_prompt', {
                          0: selected.assignee ?? '',
                          1: plainText(selected.doNow ?? selected.cheapCheck),
                        }),
                      )
                    }
                  >
                    {localize('com_ceo_assign_to', { 0: selected.assignee })}
                  </Btn>
                )}
                <Btn
                  primary={!selected.assignee}
                  small
                  icon={selected.assignee ? undefined : MessageSquare}
                  disabled={!advisor.ready}
                  onClick={() =>
                    advisor.open(localize('com_ceo_claim_ask', { 0: selected.text.text }))
                  }
                >
                  {localize('com_ceo_ask_more')}
                </Btn>
              </div>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
