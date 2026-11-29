import { useState } from 'react';
import type { Block } from '../blocks';
import { Page, PageHead, StateBox, strategyYear, useSources, webSourceIds } from '../ui';
import { BlockCard, EvidencePanel, provenancesIn } from '../blocks';
import { useStrategyOverviewQuery } from '~/data-provider/Strategy';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

/** Blocks with evidence first, then in page order. */
function moneyBlocks(blocks: Block[]): Block[] {
  const slots: Block['slot'][] = ['core', 'numbers', 'market', 'risks'];
  return blocks
    .filter((block) => block.money)
    .sort(
      (a, b) =>
        Number(!a.evidence) - Number(!b.evidence) ||
        slots.indexOf(a.slot) - slots.indexOf(b.slot) ||
        a.order - b.order,
    );
}

/** "Tiền": the cash blocks of the strategy page, with what each number stands on beside it. */
export default function MoneyPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const query = useStrategyOverviewQuery(companyId);
  const blocks = moneyBlocks(query.data?.blocks?.items ?? []);
  const sources = useSources(companyId, webSourceIds(provenancesIn(blocks)));
  /** null: the first block with evidence is open; '' : the panel was closed. */
  const [peek, setPeek] = useState<string | null>(null);
  const openId = peek ?? blocks.find((block) => block.evidence)?.id ?? '';
  const peeked = blocks.find((block) => block.id === openId && block.evidence);
  const head = (
    <PageHead
      title={localize('com_strategy_nav_money')}
      group={localize('com_ceo_strategy_year', { 0: strategyYear(query.data) })}
    />
  );
  if (query.isLoading || query.isError || !companyId)
    return (
      <>
        {head}
        <Page>
          <StateBox kind={query.isError ? 'error' : 'loading'} onRetry={() => query.refetch()} />
        </Page>
      </>
    );
  if (!blocks.length)
    return (
      <>
        {head}
        <Page>
          <StateBox kind="empty" />
        </Page>
      </>
    );
  return (
    <>
      {head}
      <div className={cn('split', peeked && 'peek')}>
        <Page>
          <h1 className="sr-only">{localize('com_strategy_nav_money')}</h1>
          {blocks.map((block) => (
            <BlockCard
              key={block.id}
              block={block}
              sources={sources}
              picked={block.id === peeked?.id}
              narrow={Boolean(peeked)}
              onEvidence={() => setPeek(block.id === peeked?.id ? '' : block.id)}
            />
          ))}
        </Page>
        {peeked?.evidence && (
          <EvidencePanel
            crumb={peeked.title}
            evidence={peeked.evidence}
            sources={sources}
            onClose={() => setPeek('')}
          />
        )}
      </div>
    </>
  );
}
