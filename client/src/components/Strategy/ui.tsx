import { Fragment, createContext, useContext, useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { dataService, QueryKeys } from 'librechat-data-provider';
import type {
  StrategyProvenance,
  StrategyOverview,
  StrategyQuantity,
  StrategyRecord,
  StrategyText,
} from 'librechat-data-provider';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks';
import type { SourceInfo } from './format';
import { formatDay, weekdayKey, formatMonth, formatQuantity, describeProvenance } from './format';
import { useAuthContext, useLocalize } from '~/hooks';
import { Ico } from './icons';
import { cn } from '~/utils';
import './ceo.css';
import './mockup.css';
import './ceo-app.css';

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'neutral';

/** The selected company's industry emoji (🪵, ☕, 📦…), provided once by the shell. */
export const CompanyEmojiContext = createContext('📦');

/** The strategy year shown in the breadcrumb: the latest goal deadline year, else next year. */
export function strategyYear(overview?: StrategyOverview, now = new Date()): number {
  const goals = overview?.goals.items ?? [];
  const years = goals.map((goal) => Number(goal.deadline.slice(0, 4)));
  const valid = years.filter((year) => Number.isFinite(year));
  return valid.length ? Math.max(...valid) : now.getFullYear() + 1;
}

/** `.btn` of the mockup: secondary by default, `pr` blue, `gh` borderless, `sm` compact. */
export function Btn({
  children,
  primary,
  ghost,
  small,
  icon: Icon,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  primary?: boolean;
  ghost?: boolean;
  small?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <button
      type="button"
      className={cn('btn', primary && 'pr', ghost && 'gh', small && 'sm', className)}
      {...props}
    >
      {Icon && <Icon className="ico xs" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** `.pc`: the square status chip. */
export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn('pc', tone !== 'neutral' && tone)}>{children}</span>;
}

/** `.lb`: the round label. */
export function Label({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn('lb', tone !== 'neutral' && tone)}>{children}</span>;
}

export function Count({ children }: { children: ReactNode }) {
  return <span className="cnt">{children}</span>;
}

export function Callout({
  tone = 'amber',
  children,
}: {
  tone?: 'amber' | 'blue' | 'red';
  children: ReactNode;
}) {
  return (
    <div className={cn('callout', tone !== 'amber' && tone)} role="note">
      <Ico n={tone === 'blue' ? 'info' : 'alert'} size="sm" className="mt2" />
      <span>{children}</span>
    </div>
  );
}

/** The mockup's advisor glyph: a rounded square with "AI" drawn in strokes. */
export function AiIcon({ className }: { className?: string }) {
  return <Ico n="ai" className={className} />;
}

/** `.mh` page header: breadcrumb on the left, actions and the Vietnamese date on the right. */
export function PageHead({
  title,
  count,
  icon: Icon,
  group,
  actions,
  showDate,
}: {
  title: string;
  count?: number | string;
  icon?: LucideIcon;
  group?: string;
  actions?: ReactNode;
  showDate?: boolean;
}) {
  const localize = useLocalize();
  const emoji = useContext(CompanyEmojiContext);
  const now = new Date();
  return (
    <header className="mh">
      <nav className="crumb" aria-label={localize('com_ceo_breadcrumb')}>
        {group && (
          <>
            <span className="emj grp" aria-hidden="true">
              {emoji}
            </span>
            <span className="grp">{group}</span>
            <Ico n="cr" size="xs" className="sep grp" />
          </>
        )}
        {Icon ? (
          <Icon className="ico sm" aria-hidden="true" />
        ) : (
          !group && <Ico n="home" size="sm" />
        )}
        <b>{title}</b>
        {count != null && count !== '' && count !== 0 && <Count>{count}</Count>}
      </nav>
      <span className="grow" />
      {actions}
      {showDate && (
        <span className="muted sm2 hdate">
          {localize(weekdayKey(now))} {formatDay(now)}
        </span>
      )}
    </header>
  );
}

/** Scrolling page body: `.home` (centred column, Today) or `.pg` (full width). */
export function Page({ children, home }: { children: ReactNode; home?: boolean }) {
  return (
    <div className="scr">
      <div className={home ? 'home' : 'pg'}>{children}</div>
    </div>
  );
}

export function StateBox({
  kind,
  onRetry,
  children,
}: {
  kind: 'loading' | 'empty' | 'error';
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const localize = useLocalize();
  const keys: Record<typeof kind, TranslationKeys> = {
    loading: 'com_strategy_state_loading',
    error: 'com_strategy_state_error',
    empty: 'com_strategy_state_empty',
  };
  return (
    <div className="state" role={kind === 'error' ? 'alert' : 'status'}>
      <p>{children ?? localize(keys[kind])}</p>
      {kind === 'error' && onRetry && <Btn onClick={onRetry}>{localize('com_strategy_retry')}</Btn>}
    </div>
  );
}

/* ---------------- sources ---------------- */

type SourceRecord = StrategyRecord<'source'>;

/** Loads the web sources a page cites so numbers can name them and link out. */
export function useSources(companyId: string | null | undefined, ids: string[]) {
  const unique = useMemo(() => Array.from(new Set(ids)).sort(), [ids]);
  const results = useQueries({
    queries: unique.map((id) => ({
      queryKey: [QueryKeys.strategyOverview, companyId, 'source', id],
      queryFn: () =>
        dataService.getStrategyResource(companyId ?? '', `sources/${id}`) as Promise<SourceRecord>,
      enabled: Boolean(companyId),
      staleTime: 10 * 60_000,
    })),
  });
  const map: Record<string, SourceInfo> = {};
  results.forEach((result, index) => {
    const data = result.data as SourceRecord | undefined;
    if (data?.url) {
      map[unique[index]] = {
        title: data.title,
        url: data.url,
        publisher: data.publisher,
        publishedAt: data.publishedAt,
      };
    }
  });
  return map;
}

/** Every provenance used inside a Text (its numbers, or its owner attribution). */
export function provenancesOf(value?: StrategyText | null): StrategyProvenance[] {
  if (!value) return [];
  if ('numbers' in value) return value.numbers.map((n) => n.provenance);
  return [value.provenance];
}

export function webSourceIds(provenances: StrategyProvenance[]): string[] {
  return provenances.flatMap((p) => {
    if (p.kind === 'web') return [p.sourceId];
    if (p.kind === 'estimate') return p.inputSourceIds ?? [];
    return [];
  });
}

/** A number shown plainly, with where it came from in the tooltip. */
export function Q({
  quantity,
  sources,
}: {
  quantity: StrategyQuantity;
  sources?: Record<string, SourceInfo>;
}) {
  const localize = useLocalize();
  const p = quantity.provenance;
  const source = p.kind === 'web' ? sources?.[p.sourceId] : undefined;
  const title = describeProvenance(p, localize, source);
  return (
    <span className="qn" title={title} aria-label={`${formatQuantity(quantity)} (${title})`}>
      {formatQuantity(quantity)}
    </span>
  );
}

/** Narrative ({0} placeholders → numbers) or owner text, rendered as plain reading text. */
export function Txt({
  value,
  sources,
}: {
  value?: StrategyText | null;
  sources?: Record<string, SourceInfo>;
}) {
  if (!value) return null;
  if (!('numbers' in value)) return <>{value.text}</>;
  const numbers = value.numbers;
  const pieces = (text: string) =>
    text.split(/(\{\d+\})/g).map((part, index) => {
      const match = /^\{(\d+)\}$/.exec(part);
      const quantity = match ? numbers[Number(match[1])] : undefined;
      return quantity ? (
        <Q key={index} quantity={quantity} sources={sources} />
      ) : (
        <span key={index}>{part}</span>
      );
    });
  // `**…**` marks emphasis in advisor-written text; an owner's own words are never parsed.
  // One wrapping span keeps the sentence whole inside flex rows (`.bh`, `.sc`, chips).
  return (
    <span>
      {value.text
        .split(/(\*\*[^*]+\*\*)/g)
        .map((chunk, index) =>
          /^\*\*[^*]+\*\*$/.test(chunk) ? (
            <b key={index}>{pieces(chunk.slice(2, -2))}</b>
          ) : (
            <Fragment key={index}>{pieces(chunk)}</Fragment>
          ),
        )}
    </span>
  );
}

/**
 * One source as the mockup's `.src` chip: an owner's or a person's words (blue), an outside
 * source (link), or the advisor's estimate (dashed purple, method on hover).
 */
export function ProvenanceLabel({
  provenance,
  sources,
}: {
  provenance: StrategyProvenance;
  sources?: Record<string, SourceInfo>;
}) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const title = describeProvenance(provenance, localize);
  if (provenance.kind === 'record')
    return (
      <span className={cn('src', provenance.outside ? 'ext' : 'so')} title={title}>
        {provenance.title}
      </span>
    );
  if (provenance.kind === 'estimate')
    return (
      <span className="src ai" title={provenance.method}>
        {localize('com_ceo_src_estimate')}
      </span>
    );
  if (provenance.kind === 'owner')
    return (
      <span className="src ceo" title={title}>
        {user?.name?.trim()
          ? localize('com_ceo_src_person', { 0: user.name.trim() })
          : localize('com_ceo_src_owner')}
      </span>
    );
  if (provenance.kind === 'company_data')
    return (
      <span className="src ceo" title={title}>
        {localize('com_ceo_src_person', { 0: provenance.speakerName })}
      </span>
    );
  const source = sources?.[provenance.sourceId];
  if (!source) return <span className="src ext">{localize('com_ceo_src_web')}</span>;
  const label = [
    source.publisher || source.title,
    source.publishedAt && formatMonth(source.publishedAt),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <a
      className="src ext"
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.title}
    >
      {label}
    </a>
  );
}

/** One chip per estimate kind, outside source, speaker, or the owner. */
function sourceKey(p: StrategyProvenance): string {
  switch (p.kind) {
    case 'estimate':
      return 'estimate';
    case 'web':
      return `web:${p.sourceId}`;
    case 'company_data':
      return `person:${p.speakerName}`;
    case 'record':
      return `record:${p.title}`;
    default:
      return 'owner';
  }
}

/** Distinct source chips behind a block, as in the footer of every mockup block. */
export function Sources({
  provenances,
  sources,
}: {
  provenances: StrategyProvenance[];
  sources?: Record<string, SourceInfo>;
}) {
  const localize = useLocalize();
  const seen = new Set<string>();
  const methods: string[] = [];
  const items: ReactNode[] = [];
  provenances.forEach((p) => {
    if (p.kind === 'estimate') {
      if (!methods.includes(p.method)) methods.push(p.method);
      return;
    }
    const key = sourceKey(p);
    if (seen.has(key)) return;
    seen.add(key);
    items.push(<ProvenanceLabel key={key} provenance={p} sources={sources} />);
  });
  /** Every estimate behind a block is one "Ước tính" chip; its methods read on hover. */
  if (methods.length)
    items.push(
      <span key="estimate" className="src ai" title={methods.join('\n')}>
        {localize('com_ceo_src_estimate')}
      </span>,
    );
  if (!items.length) return null;
  return (
    <span className="chips" aria-label={localize('com_ceo_sources')}>
      {items}
    </span>
  );
}

/** Labelled block in a detail panel ("QUÂN SƯ NÓI THẲNG"): the mockup's `.r3m`. */
export function Block({
  label,
  highlight,
  children,
}: {
  label: string;
  highlight?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn('r3m', highlight && 'a')}>
      <b>{label}</b>
      {children}
    </div>
  );
}
