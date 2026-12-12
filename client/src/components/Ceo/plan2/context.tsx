import { createContext, useCallback, useContext, useMemo } from 'react';
import { aop } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { ChatExtra, DiffChip, Plan2Ui, Pane } from './state';
import type { ScenarioColumn } from './model';
import { chipAction, estIdx, flagIdx, valOf } from './model';

type Plan2 = aop.plan2.Plan2;

export interface Plan2Host {
  /** Opens the books (MISA, Excel or CSV) the owner loads to replace estimates. */
  onLoadData?: () => void;
  onBooks?: () => void;
  onNew?: () => void;
  /** Sends a free message to the advisor; without it the message is only noted. */
  onAsk?: (text: string) => void;
  /** The saved versions for the version select, newest first. */
  versions?: Array<{ id: string; label: string }>;
  /** "Số liệu đến …", when the figures have a known cut-off date. */
  dataAsOf?: string;
  /** The date the current draft was built, shown in the status chip. */
  draftDate?: string;
  onVersion?: (id: string) => void;
  /** Answers a question an opened card asks (ids card1, card2, …); the host rebuilds the plan. */
  /** Returns why the answer could not be read, so the card asks again. */
  onCardAnswer?: (id: string, value: string) => string | void;
  /** The host's one banner for what is estimated and why the plan is a draft, in place of both. */
  banner?: ReactNode;
}

export interface Plan2Actions {
  set: (patch: Partial<Plan2Ui>) => void;
  openDoc: (doc: number) => void;
  openCard: (card: number) => void;
  setPane: (pane: Pane) => void;
  confirmRow: (i: number) => void;
  editRow: (i: number | null) => void;
  saveRow: (i: number, value: string) => void;
  pickSwitch: (key: string, option: number) => void;
  confirmSheet: (how: 'all' | 'later') => void;
  answer: (value: string | null, how: 'tap' | 'type' | 'skip') => void;
  finish: (threshold?: string) => void;
  chip: (text: string) => void;
  slide: (k: number, value: number, diff: DiffChip | null) => void;
  say: (text: string) => void;
}

interface Plan2ContextValue {
  plan: Plan2;
  ui: Plan2Ui;
  host: Plan2Host;
  act: Plan2Actions;
}

const Plan2Context = createContext<Plan2ContextValue | null>(null);

const NOTED = 'Đã ghi. Em đổi theo và cập nhật cả 11 tài liệu khi anh/chị nạp số thật.';

/** The threshold the owner typed, or null when they kept the proposed one. */
function typedThreshold(plan: aop.plan2.Plan2, typed: string | null | undefined): string | null {
  const v = typed?.trim();
  return v && v !== plan.company.threshold.value ? v : null;
}

function withExtra(ui: Plan2Ui, doc: number, lines: ChatExtra[]): Plan2Ui['extra'] {
  return { ...ui.extra, [doc]: [...(ui.extra[doc] ?? []), ...lines] };
}

/** Every plan screen reads one plan and one screen state; the host owns where both live. */
export function Plan2Provider({
  plan,
  ui,
  onUi,
  host = {},
  children,
}: {
  plan: Plan2;
  ui: Plan2Ui;
  onUi: (update: (ui: Plan2Ui) => Plan2Ui) => void;
  host?: Plan2Host;
  children: ReactNode;
}) {
  const update = useCallback((fn: (ui: Plan2Ui) => Plan2Ui) => onUi(fn), [onUi]);

  const act = useMemo<Plan2Actions>(() => {
    const set = (patch: Partial<Plan2Ui>) => update((u) => ({ ...u, ...patch }));
    return {
      set,
      openDoc: (doc) =>
        update((u) =>
          u.step >= 5
            ? { ...u, doc, card: 0, sub: 0, drawer: false, pane: 'doc' }
            : { ...u, drawer: false, pane: 'doc' },
        ),
      openCard: (card) => set({ doc: 7, sub: 0, card, pane: 'doc' }),
      setPane: (pane) => set({ pane }),
      confirmRow: (i) => update((u) => (u.ok.includes(i) ? u : { ...u, ok: [...u.ok, i] })),
      editRow: (i) => set({ edit: i }),
      saveRow: (i, value) =>
        update((u) => {
          const v = value.trim();
          if (!v) {
            return { ...u, edit: null };
          }
          const old = valOf(plan, u, i);
          const changed = v !== old;
          return {
            ...u,
            edit: null,
            vals: changed ? { ...u.vals, [i]: v } : u.vals,
            ok: u.ok.includes(i) ? u.ok : [...u.ok, i],
            diff:
              changed && u.step >= 5
                ? [{ label: plan.company.numbers[i].name, from: old, to: v, tone: '' }]
                : u.diff,
          };
        }),
      pickSwitch: (key, option) => update((u) => ({ ...u, sw: { ...u.sw, [key]: option } })),
      confirmSheet: (how) =>
        update((u) => ({
          ...u,
          sheet: how,
          ok: how === 'all' ? plan.company.numbers.map((_, i) => i) : u.ok,
          step: 4,
          q: 0,
          pane: 'chat',
        })),
      answer: (value, how) =>
        update((u) => {
          const ans = [...u.ans];
          const hows = [...u.how];
          ans[u.q] = value;
          hows[u.q] = how;
          return { ...u, ans, how: hows, q: u.q + 1 };
        }),
      finish: (threshold) =>
        update((u) => ({
          ...u,
          thVal: typedThreshold(plan, threshold),
          thHow: typedThreshold(plan, threshold) ? 'type' : 'tap',
          thEdit: false,
          step: 5,
          doc: 0,
          card: 0,
          sub: 0,
          built: true,
          pane: 'chat',
        })),
      chip: (text) =>
        update((u) => {
          const a = chipAction(plan, text);
          switch (a.kind) {
            case 'gap': {
              const { picked, pickedKeep } = plan.extra;
              return {
                ...u,
                gap: a.pick,
                extra: withExtra(u, 0, [
                  { who: 'me', text },
                  { who: 'qs', text: a.pick === 1 ? picked : pickedKeep },
                ]),
                diff:
                  a.pick === 1
                    ? [
                        {
                          label: 'Đích chuẩn 2027',
                          from: 'chờ chọn',
                          to: plan.company.plan.kpis[0]?.value ?? '',
                          tone: 'good',
                        },
                      ]
                    : u.diff,
              };
            }
            case 'fix':
              return { ...u, doc: 3, card: 0, hl: a.row, edit: a.row, pane: 'doc' };
            case 'card':
              return { ...u, doc: 7, sub: 0, card: a.card, pane: 'doc' };
            case 'doc':
              return { ...u, doc: a.doc, card: 0, pane: 'doc' };
            default:
              return {
                ...u,
                extra: withExtra(u, u.doc, [
                  { who: 'me', text },
                  { who: 'qs', text: NOTED },
                ]),
              };
          }
        }),
      slide: (k, value, diff) =>
        update((u) => ({ ...u, sl: { ...u.sl, [k]: value }, diff: diff ? [diff] : u.diff })),
      say: (text) =>
        update((u) => ({
          ...u,
          extra: withExtra(u, u.doc, [
            { who: 'me', text },
            {
              who: 'qs',
              text: 'Em ghi giả định này. Khi anh/chị nạp số thật, em tính lại cả 11 tài liệu và hiện ở “Điều gì vừa đổi”.',
            },
          ]),
        })),
    };
  }, [plan, update]);

  const value = useMemo(() => ({ plan, ui, host, act }), [plan, ui, host, act]);
  return <Plan2Context.Provider value={value}>{children}</Plan2Context.Provider>;
}

export function usePlan2(): Plan2ContextValue {
  const ctx = useContext(Plan2Context);
  if (!ctx) {
    throw new Error('usePlan2 needs a Plan2Provider');
  }
  return ctx;
}

/** Rows still estimated and the flagged one, which the banners and footers mention. */
export function useEstimates() {
  const { plan, ui } = usePlan2();
  return { est: estIdx(plan, ui), flag: flagIdx(plan) };
}

export type { ScenarioColumn };
