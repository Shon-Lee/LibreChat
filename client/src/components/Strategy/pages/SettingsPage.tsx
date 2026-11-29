import { useAtom, useSetAtom } from 'jotai';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { StrategyOverview, StrategyRecord } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks';
import type { Localize } from '../format';
import {
  Btn,
  Label,
  Sources,
  StateBox,
  Txt,
  provenancesOf,
  strategyYear,
  useSources,
  webSourceIds,
} from '../ui';
import { formatDay, formatShortDay, formatTime, initials, plainText, weekdayKey } from '../format';
import { useStrategyOverviewQuery } from '~/data-provider/Strategy';
import { settingsOpenAtom } from '~/components/Nav/Settings';
import { createStorageAtom } from '~/store/jotai-utils';
import { useAuthContext, useLocalize } from '~/hooks';
import { nextRoundWindow } from './CheckInsPage';
import { useChatUploads } from './DocumentsPage';
import { callName } from './AssistantPage';
import { STRATEGY_BASE } from '../shared';
import { Ico } from '../icons';
import { cn } from '~/utils';
import '../screens.css';

type Head = StrategyRecord<'head'>;
type Note = StrategyRecord<'notebook'>;
type Tone = 'neutral' | 'green' | 'amber';
type Row = {
  icon: string;
  label: TranslationKeys;
  note?: TranslationKeys;
  state: Tone;
  value: TranslationKeys;
};

export type FontSize = 'm' | 'l' | 'xl';
/** The owner's text size for the strategy area, kept on this device. */
export const fontSizeAtom = createStorageAtom<FontSize>('ceoFontSize', 'm');
export const fontSizeClass: Record<FontSize, string | undefined> = {
  m: undefined,
  l: 'fs-l',
  xl: 'fs-xl',
};
const fontKeys: Record<FontSize, TranslationKeys> = {
  m: 'com_ceo_set_font_m',
  l: 'com_ceo_set_font_l',
  xl: 'com_ceo_set_font_xl',
};

export type SettingsSection =
  | 'general'
  | 'users'
  | 'sources'
  | 'data'
  | 'calendar'
  | 'templates'
  | 'personal'
  | 'reminders';

/** The settings menu of mockup v4 screen 19: company settings, then the owner's own. */
export const settingsSections: {
  id: SettingsSection;
  icon: string;
  label: TranslationKeys;
  group: 'company' | 'personal';
}[] = [
  { id: 'general', icon: 'settings', label: 'com_ceo_set_general', group: 'company' },
  { id: 'users', icon: 'users', label: 'com_ceo_set_users', group: 'company' },
  { id: 'sources', icon: 'plug', label: 'com_ceo_set_sources', group: 'company' },
  { id: 'data', icon: 'shield', label: 'com_ceo_set_data', group: 'company' },
  { id: 'calendar', icon: 'cal', label: 'com_ceo_set_calendar', group: 'company' },
  { id: 'templates', icon: 'grid', label: 'com_ceo_set_templates', group: 'company' },
  { id: 'personal', icon: 'user', label: 'com_ceo_set_personal', group: 'personal' },
  { id: 'reminders', icon: 'bell', label: 'com_ceo_set_reminders', group: 'personal' },
];

const TONES = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];

/** Where the advisor's numbers come from; file upload follows this deployment's file config. */
export function feedRows(uploads: boolean): Row[] {
  return [
    {
      icon: 'chat',
      label: 'com_ceo_feed_owner',
      note: 'com_ceo_feed_owner_note',
      state: 'green',
      value: 'com_ceo_set_on',
    },
    {
      icon: 'users',
      label: 'com_ceo_feed_heads',
      note: 'com_ceo_feed_heads_note',
      state: 'green',
      value: 'com_ceo_set_on',
    },
    {
      icon: 'globe',
      label: 'com_ceo_feed_web',
      note: 'com_ceo_feed_web_note',
      state: 'green',
      value: 'com_ceo_set_on',
    },
    uploads
      ? {
          icon: 'clip',
          label: 'com_ceo_feed_files',
          note: 'com_ceo_feed_files_note',
          state: 'green',
          value: 'com_ceo_set_on',
        }
      : {
          icon: 'clip',
          label: 'com_ceo_feed_files',
          note: 'com_ceo_feed_files_off',
          state: 'neutral',
          value: 'com_ceo_set_not_on',
        },
    {
      icon: 'db',
      label: 'com_ceo_feed_misa',
      note: 'com_ceo_feed_misa_note',
      state: 'neutral',
      value: 'com_ceo_set_not_linked',
    },
    {
      icon: 'sheet',
      label: 'com_ceo_feed_sheets',
      note: 'com_ceo_feed_sheets_note',
      state: 'neutral',
      value: 'com_ceo_set_not_linked',
    },
  ];
}

/** Promises about the owner's data that this build keeps. */
const promises: TranslationKeys[] = [
  'com_ceo_data_sourced',
  'com_ceo_data_verbatim',
  'com_ceo_data_heads_link',
  'com_ceo_data_approve',
];

/** Who signed a decision: the owner, a team lead who said it, or the advisor's note. */
export function decider(entry: Note, owner: string, localize: Localize): string {
  const provenance = entry.provenance;
  if (provenance?.kind === 'company_data') return provenance.speakerName;
  if (provenance?.kind === 'owner' || entry.decisionRef) return owner;
  return localize('com_ceo_docs_by_advisor');
}

/** The newest decisions in the notebook, at most `max`. */
export function latestDecisions(overview: StrategyOverview, max = 6): Note[] {
  return overview.notebook.items
    .filter((entry) => entry.type === 'decision')
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, max);
}

function Heading({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return (
    <div className="row seth">
      <div className="grow">
        <h1>{title}</h1>
        <p className="muted">{sub}</p>
      </div>
      {action}
    </div>
  );
}

function FontSizeControl() {
  const localize = useLocalize();
  const [size, setSize] = useAtom(fontSizeAtom);
  return (
    <div className="seg fseg" role="group" aria-label={localize('com_ceo_set_font')}>
      {(['m', 'l', 'xl'] as const).map((value) => (
        <button
          key={value}
          type="button"
          className={cn(size === value && 'on')}
          aria-pressed={size === value}
          onClick={() => setSize(value)}
        >
          {localize(fontKeys[value])}
        </button>
      ))}
    </div>
  );
}

function OpenAppSettings() {
  const localize = useLocalize();
  const openSettings = useSetAtom(settingsOpenAtom);
  return (
    <Btn small onClick={() => openSettings(true)}>
      {localize('com_ceo_set_more_open')}
    </Btn>
  );
}

function StateLabel({ row }: { row: Row }) {
  const localize = useLocalize();
  return <Label tone={row.state}>{localize(row.value)}</Label>;
}

/** Devin-style rows: what it is and a short line under it, the value or control on the right. */
function Pref({
  icon,
  label,
  note,
  children,
}: {
  icon?: string;
  label: string;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="pref">
      {icon && (
        <span className="dic" aria-hidden="true">
          <Ico n={icon} size="sm" />
        </span>
      )}
      <div className="grow">
        <b>{label}</b>
        {note && <p>{note}</p>}
      </div>
      {children}
    </div>
  );
}

function FeedsCard({ uploads }: { uploads: boolean }) {
  const localize = useLocalize();
  return (
    <section className="card scard" aria-labelledby="ceo-feeds">
      <b className="sm2" id="ceo-feeds">
        {localize('com_ceo_set_sources')}
      </b>
      {feedRows(uploads).map((row) => (
        <div key={row.label} className="row sm2">
          <Ico n={row.icon} size="xs" />
          <span className="grow">{localize(row.label)}</span>
          <StateLabel row={row} />
        </div>
      ))}
    </section>
  );
}

function DataCard() {
  const localize = useLocalize();
  return (
    <section className="card scard" aria-labelledby="ceo-data">
      <b className="sm2" id="ceo-data">
        {localize('com_ceo_set_data')}
      </b>
      {promises.map((key) => (
        <div key={key} className="ck">
          <span className="st done" aria-hidden="true" />
          <span>{localize(key)}</span>
        </div>
      ))}
    </section>
  );
}

function MineCard({ name }: { name: string }) {
  const localize = useLocalize();
  return (
    <section className="card scard" aria-labelledby="ceo-mine">
      <b className="sm2" id="ceo-mine">
        {name ? localize('com_ceo_set_mine', { 0: name }) : localize('com_ceo_set_mine_plain')}
      </b>
      <div className="row sm2">
        {localize('com_ceo_set_call_me')}
        <span className="grow" />
        <b className="fw5">{name || '—'}</b>
      </div>
      <div className="row sm2">
        {localize('com_ceo_set_font')}
        <span className="grow" />
        <FontSizeControl />
      </div>
      <div className="row sm2">
        <span className="grow">{localize('com_ceo_set_more_note')}</span>
        <OpenAppSettings />
      </div>
    </section>
  );
}

function UsersSection({ overview, owner }: { overview: StrategyOverview; owner: string }) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const uploads = useChatUploads();
  const heads = overview.heads.items;
  const active = heads.filter((head) => head.active);
  const off = heads.filter((head) => !head.active);
  const decisions = latestDecisions(overview);
  const tone = (head: Head) => TONES[heads.indexOf(head) % TONES.length];
  const names = (list: Head[]) => list.map((head) => head.name).join(', ');
  const person = (head: Head) => (
    <td className="nowrap">
      <span className="row">
        <span className={cn('av', tone(head))} aria-hidden="true">
          {initials(head.name)}
        </span>
        {head.name}
      </span>
    </td>
  );
  return (
    <>
      <Heading
        title={localize('com_ceo_set_users')}
        sub={localize('com_ceo_set_users_sub')}
        action={
          <Btn primary onClick={() => navigate(`${STRATEGY_BASE}/check-ins`)}>
            {localize('com_ceo_set_invite')}
          </Btn>
        }
      />
      <div className="kp k3">
        <div>
          <span className="l">{localize('com_ceo_set_kp_accounts')}</span>
          <span className="v">1</span>
          <span className="s">{localize('com_ceo_set_kp_accounts_sub', { 0: owner })}</span>
        </div>
        <div>
          <span className="l">{localize('com_ceo_set_kp_heads')}</span>
          <span className="v">{active.length}</span>
          <span className="s">{names(active) || localize('com_ceo_set_kp_heads_none')}</span>
        </div>
        <div>
          <span className="l">{localize('com_ceo_set_kp_off')}</span>
          <span className="v">{off.length}</span>
          <span className="s">{names(off) || '—'}</span>
        </div>
      </div>
      <div className="setb">
        <div className="setl">
          <div className="tbw">
            <table className="tb2 stack people">
              <thead>
                <tr>
                  <th>{localize('com_ceo_set_col_person')}</th>
                  <th>{localize('com_ceo_set_col_role')}</th>
                  <th>{localize('com_ceo_set_col_can')}</th>
                  <th>{localize('com_ceo_set_col_cannot')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="nowrap">
                    <span className="row">
                      <span className="av ceo" aria-hidden="true">
                        {initials(owner)}
                      </span>
                      {owner}
                    </span>
                  </td>
                  <td className="nowrap">{localize('com_ceo_set_role_owner')}</td>
                  <td data-l={localize('com_ceo_set_col_can')}>
                    {localize('com_ceo_set_owner_can')}
                  </td>
                  <td className="muted" data-l={localize('com_ceo_set_col_cannot')}>
                    —
                  </td>
                </tr>
                {active.map((head, index) => (
                  <tr key={head.id}>
                    {person(head)}
                    <td className="nowrap">{head.role}</td>
                    {index === 0 && (
                      <>
                        <td
                          rowSpan={active.length}
                          className="span"
                          data-l={localize('com_ceo_set_col_can')}
                        >
                          {localize('com_ceo_set_head_can')}
                        </td>
                        <td
                          rowSpan={active.length}
                          className="span muted"
                          data-l={localize('com_ceo_set_col_cannot')}
                        >
                          {localize('com_ceo_set_head_cannot')}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                {off.map((head) => (
                  <tr key={head.id}>
                    {person(head)}
                    <td className="nowrap">{head.role}</td>
                    <td>
                      <Label>{localize('com_ceo_set_head_off')}</Label>
                    </td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="tt tlog">
              <Ico n="history" size="sm" />
              <b>{localize('com_ceo_set_log')}</b>
              <span className="muted sm2">{localize('com_ceo_set_log_sub')}</span>
              <span className="grow" />
              <Link className="lk sm2" to={`${STRATEGY_BASE}/notebook`}>
                {localize('com_ceo_set_log_all')}
              </Link>
            </div>
            {decisions.length ? (
              <table className="tb2 stack">
                <thead>
                  <tr>
                    <th>{localize('com_ceo_set_col_at')}</th>
                    <th>{localize('com_ceo_set_col_decided')}</th>
                    <th>{localize('com_ceo_set_col_who')}</th>
                  </tr>
                </thead>
                <tbody>
                  {decisions.map((entry) => (
                    <tr key={entry.id}>
                      <td className="nowrap" data-l={localize('com_ceo_set_col_at')}>
                        {formatShortDay(entry.date)} {formatTime(entry.date)}
                      </td>
                      <td data-l={localize('com_ceo_set_col_decided')}>{plainText(entry.text)}</td>
                      <td className="nowrap" data-l={localize('com_ceo_set_col_who')}>
                        {decider(entry, owner, localize)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted sm2 tpad">{localize('com_ceo_set_log_empty')}</p>
            )}
          </div>
          <p className="muted sm2">{localize('com_ceo_set_invite_note')}</p>
        </div>
        <div className="setc">
          <FeedsCard uploads={uploads} />
          <DataCard />
          <MineCard name={owner} />
        </div>
      </div>
    </>
  );
}

function GeneralSection({
  overview,
  companyId,
}: {
  overview: StrategyOverview;
  companyId: string;
}) {
  const localize = useLocalize();
  const navigate = useNavigate();
  const company = overview.company;
  const summary = provenancesOf(company.profileSummary);
  const sources = useSources(companyId, webSourceIds(summary));
  return (
    <>
      <Heading title={localize('com_ceo_set_general')} sub={localize('com_ceo_set_general_sub')} />
      <div className="prefs">
        <Pref label={localize('com_ceo_set_company_name')}>
          <span className="pv">{company.name || localize('com_ceo_company_unnamed')}</span>
        </Pref>
        <Pref label={localize('com_ceo_set_industry')}>
          <span className="pv">{company.industry || '—'}</span>
        </Pref>
        <Pref label={localize('com_ceo_set_region')}>
          <span className="pv">{company.region || '—'}</span>
        </Pref>
        <Pref label={localize('com_ceo_set_website')}>
          {company.websiteUrl ? (
            <a
              className="lk pv"
              href={company.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {company.websiteUrl.replace(/^https?:\/\//, '')}
            </a>
          ) : (
            <span className="pv">—</span>
          )}
        </Pref>
        {company.profileSummary && (
          <Pref
            label={localize('com_ceo_set_profile')}
            note={
              <>
                <Txt value={company.profileSummary} sources={sources} />{' '}
                <Sources provenances={summary} sources={sources} />
              </>
            }
          />
        )}
      </div>
      <div className="row">
        <p className="muted sm2 grow">{localize('com_ceo_set_general_edit')}</p>
        <Btn small onClick={() => navigate(`${STRATEGY_BASE}/assistant`)}>
          {localize('com_ceo_set_tell_advisor')}
        </Btn>
      </div>
    </>
  );
}

function SourcesSection() {
  const localize = useLocalize();
  const uploads = useChatUploads();
  return (
    <>
      <Heading title={localize('com_ceo_set_sources')} sub={localize('com_ceo_set_sources_sub')} />
      <div className="prefs">
        {feedRows(uploads).map((row) => (
          <Pref
            key={row.label}
            icon={row.icon}
            label={localize(row.label)}
            note={row.note && localize(row.note)}
          >
            <StateLabel row={row} />
          </Pref>
        ))}
      </div>
    </>
  );
}

function DataSection() {
  const localize = useLocalize();
  return (
    <>
      <Heading title={localize('com_ceo_set_data')} sub={localize('com_ceo_set_data_sub')} />
      <div className="prefs">
        {promises.map((key) => (
          <div key={key} className="pref ck">
            <span className="st done" aria-hidden="true" />
            <span className="grow">{localize(key)}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function CalendarSection({ overview }: { overview: StrategyOverview }) {
  const localize = useLocalize();
  const next = nextRoundWindow();
  const round = overview.round;
  let roundText = localize('com_ceo_set_round_none');
  if (round?.status === 'open')
    roundText = localize('com_ceo_set_round_open', {
      0: localize(weekdayKey(round.closesAt)),
      1: formatDay(round.closesAt),
      2: formatTime(round.closesAt),
    });
  else if (round?.status === 'draft')
    roundText = localize('com_ceo_set_round_draft', { 0: formatShortDay(round.weekOf) });
  else if (round?.status === 'closed')
    roundText = localize('com_ceo_set_round_closed', { 0: formatShortDay(round.weekOf) });
  return (
    <>
      <Heading
        title={localize('com_ceo_set_calendar')}
        sub={localize('com_ceo_set_calendar_sub')}
      />
      <div className="prefs">
        <Pref
          icon="cal"
          label={localize('com_ceo_set_year')}
          note={localize('com_ceo_set_year_note')}
        >
          <span className="pv">
            {localize('com_ceo_set_year_value', { 0: strategyYear(overview) })}
          </span>
        </Pref>
        <Pref
          icon="clock"
          label={localize('com_ceo_set_weekly')}
          note={localize('com_ceo_set_weekly_note')}
        >
          <span className="pv">
            {localize('com_ceo_set_weekly_value', {
              0: localize(weekdayKey(next.closesAt)),
              1: formatTime(next.closesAt),
            })}
          </span>
        </Pref>
        <Pref icon="chat" label={localize('com_ceo_set_this_week')} note={roundText}>
          <Link className="lk sm2" to={`${STRATEGY_BASE}/check-ins`}>
            {localize('com_strategy_nav_check_ins')}
          </Link>
        </Pref>
      </div>
    </>
  );
}

function TemplatesSection({ overview }: { overview: StrategyOverview }) {
  const localize = useLocalize();
  return (
    <>
      <Heading
        title={localize('com_ceo_set_templates')}
        sub={localize('com_ceo_set_templates_sub')}
      />
      <div className="prefs">
        <Pref
          icon="grid"
          label={localize('com_ceo_set_industry')}
          note={localize('com_ceo_set_industry_note')}
        >
          <span className="pv">{overview.company.industry || localize('com_ceo_set_not_set')}</span>
        </Pref>
        <Pref
          icon="plus"
          label={localize('com_ceo_add_company')}
          note={localize('com_ceo_set_add_note')}
        >
          <Link className="btn sm" to={`${STRATEGY_BASE}/start`}>
            {localize('com_ceo_add_company')}
          </Link>
        </Pref>
      </div>
    </>
  );
}

function PersonalSection({ name }: { name: string }) {
  const localize = useLocalize();
  return (
    <>
      <Heading
        title={localize('com_ceo_set_personal')}
        sub={localize('com_ceo_set_personal_sub')}
      />
      <div className="prefs">
        <Pref
          icon="user"
          label={localize('com_ceo_set_call_me')}
          note={localize('com_ceo_set_call_me_note')}
        >
          <span className="pv">{name || '—'}</span>
        </Pref>
        <Pref
          icon="sliders"
          label={localize('com_ceo_set_font')}
          note={localize('com_ceo_set_font_note')}
        >
          <FontSizeControl />
        </Pref>
        <Pref
          icon="settings"
          label={localize('com_ceo_set_more')}
          note={localize('com_ceo_set_more_note')}
        >
          <OpenAppSettings />
        </Pref>
      </div>
    </>
  );
}

function RemindersSection() {
  const localize = useLocalize();
  return (
    <>
      <Heading
        title={localize('com_ceo_set_reminders')}
        sub={localize('com_ceo_set_reminders_sub')}
      />
      <div className="prefs">
        <Pref
          icon="home"
          label={localize('com_ceo_set_remind_today')}
          note={localize('com_ceo_set_remind_today_note')}
        >
          <Label tone="green">{localize('com_ceo_set_on')}</Label>
        </Pref>
        <Pref
          icon="bell"
          label={localize('com_ceo_set_remind_push')}
          note={localize('com_ceo_set_remind_push_note')}
        >
          <Label tone="amber">{localize('com_ceo_set_soon')}</Label>
        </Pref>
      </div>
    </>
  );
}

export default function SettingsPage({ companyId }: { companyId?: string | null }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const { section } = useParams();
  const query = useStrategyOverviewQuery(companyId);
  const current = settingsSections.find((item) => item.id === section)?.id ?? 'users';
  const name = callName(user?.name || user?.username);
  const overview = query.data;
  let content: ReactNode;
  if (current === 'sources') content = <SourcesSection />;
  else if (current === 'data') content = <DataSection />;
  else if (current === 'personal') content = <PersonalSection name={name} />;
  else if (current === 'reminders') content = <RemindersSection />;
  else if (!companyId || !overview)
    content = query.isError ? (
      <StateBox kind="error" onRetry={() => query.refetch()} />
    ) : (
      <StateBox kind="loading" />
    );
  else if (current === 'general')
    content = <GeneralSection overview={overview} companyId={companyId} />;
  else if (current === 'calendar') content = <CalendarSection overview={overview} />;
  else if (current === 'templates') content = <TemplatesSection overview={overview} />;
  else content = <UsersSection overview={overview} owner={name || localize('com_ceo_docs_you')} />;
  return (
    <div className="scr">
      <div className={cn('pg set', current !== 'users' && 'narrow')}>{content}</div>
    </div>
  );
}
