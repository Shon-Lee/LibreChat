import { aop } from 'librechat-data-provider';
import type { ResearchRecord } from './state';
import { ELEMENT_NAMES } from './elements';

/** The research steps in the order the owner reads them. */
export const STEPS = aop.DOSSIER_GROUPS;
export type Step = aop.DossierGroup;

export const STEP_NAMES: Readonly<Record<Step, string>> = {
  site: 'Đọc website',
  macro: 'Kinh tế chung',
  industry: 'Ngành',
  company: 'Công ty',
  regulation: 'Quy định và rủi ro',
  synthesis: 'Tổng hợp chiến lược',
};

/**
 * The elements each step looks for, from the research server's own `SECTION_ELEMENTS`. An element two
 * steps touch (A15 and A16, which the regulation step adds to) counts once, under the first; the site
 * read lands none of its own.
 */
function stepElements(): Record<Step, readonly aop.ElementId[]> {
  const seen = new Set<aop.ElementId>();
  const firstOnly = (ids: readonly aop.ElementId[]): aop.ElementId[] => {
    const own = ids.filter((id) => !seen.has(id));
    own.forEach((id) => seen.add(id));
    return own;
  };
  const from = aop.SECTION_ELEMENTS;
  return {
    site: [],
    macro: firstOnly(from.macro),
    industry: firstOnly(from.industry),
    company: firstOnly(from.company),
    regulation: firstOnly(from.regulation),
    synthesis: firstOnly(from.synthesis),
  };
}

export const STEP_ELEMENTS: Readonly<Record<Step, readonly aop.ElementId[]>> = stepElements();

const STEP_OF_ELEMENT = new Map<aop.ElementId, Step>(
  STEPS.flatMap((step) => STEP_ELEMENTS[step].map((id) => [id, step] as const)),
);

export const stepOfElement = (id: aop.ElementId): Step | null => STEP_OF_ELEMENT.get(id) ?? null;

/** The step a server label belongs to, for jobs whose step events carry only the label. */
export function stepOfLabel(label: string): Step | null {
  const text = label.toLowerCase();
  if (text.includes('website')) {
    return 'site';
  }
  if (text.includes('vĩ mô')) {
    return 'macro';
  }
  if (text.includes('quy định') || text.includes('ràng buộc')) {
    return 'regulation';
  }
  if (text.includes('tầm nhìn') || text.includes('hướng đi')) {
    return 'synthesis';
  }
  if (text.includes('báo cáo tài chính') || text.includes('thường niên')) {
    return 'company';
  }
  if (text.includes('ngành')) {
    return 'industry';
  }
  return null;
}

/** What a step event says beyond its label. Every field is optional, so an old job still reads. */
export interface StepDetail {
  label: string;
  step: Step | null;
  phase?: aop.ResearchPhase;
  query?: string;
  title?: string;
  host?: string;
  /** Lines this step found, sent when it is done. */
  count?: number;
}

/** Reads a step event or a GET `stepEvents` row; a job that sends only the label maps by its words. */
export function readStep(event: aop.ResearchStep): StepDetail {
  return {
    label: event.label,
    step: event.section ?? stepOfLabel(event.label),
    phase: event.phase,
    query: event.query?.trim() || undefined,
    title: event.source?.title?.trim() || undefined,
    host: event.source?.host?.trim() || undefined,
    count: event.count,
  };
}

export type RowState = 'wait' | 'now' | 'done' | 'failed' | 'stopped';

export interface ChecklistRow {
  step: Step;
  name: string;
  state: RowState;
  /** Lines found for this step, and how many it looks for (0 for the site read). */
  found: number;
  total: number;
  /** What the active step is reading or searching right now, or the latest line it landed. */
  live: string | null;
  failure: aop.DossierFailure | null;
}

const LATER: Readonly<Record<Step, readonly Step[]>> = {
  site: ['industry', 'company', 'regulation', 'synthesis'],
  macro: ['synthesis'],
  industry: ['synthesis'],
  company: ['synthesis'],
  regulation: ['synthesis'],
  synthesis: [],
};

function liveLine(
  step: Step,
  details: StepDetail[],
  rec: Pick<ResearchRecord, 'host' | 'items'>,
): string | null {
  const latest = [...details].reverse().find((d) => d.step === step);
  if (latest?.phase === 'read' && (latest.title || latest.host)) {
    return latest.title
      ? `Đang đọc: ${latest.title}${latest.host ? ` (${latest.host})` : ''}`
      : `Đang đọc: ${latest.host}`;
  }
  if (latest?.phase === 'search' && latest.query) {
    return `Đang tìm: ${latest.query}`;
  }
  if (step === 'site') {
    return `Đang đọc: ${rec.host}`;
  }
  const landed = [...rec.items]
    .reverse()
    .find((i) => i.status !== 'missing' && stepOfElement(i.elementId) === step);
  if (landed) {
    return `Vừa có: ${landed.elementId} ${ELEMENT_NAMES[landed.elementId]}`;
  }
  return latest?.label ?? null;
}

/**
 * The wait screen's checklist, built only from what the record holds (labels, step details, lines and
 * failures), so a reload that replays the job through GET shows the same states.
 */
export function checklist(
  rec: Pick<
    ResearchRecord,
    'status' | 'steps' | 'stepDetails' | 'items' | 'failures' | 'retrying' | 'host'
  >,
): ChecklistRow[] {
  // Labels alone (an old job, or a GET replay) and the richer details read together; details come last.
  const details: StepDetail[] = [
    ...rec.steps.map((label) => readStep({ label })),
    ...(rec.stepDetails ?? []),
  ];
  const seen = new Set<Step>();
  const phase = new Map<Step, aop.ResearchPhase>();
  const counted = new Map<Step, number>();
  for (const d of details) {
    if (!d.step) {
      continue;
    }
    seen.add(d.step);
    if (d.phase) {
      phase.set(d.step, d.phase);
    }
    if (d.phase === 'done' && d.count !== undefined) {
      counted.set(d.step, d.count);
    }
  }
  const running = rec.status === 'running';
  const retrying = new Set<string>(rec.retrying);

  return STEPS.map((step) => {
    const ids = STEP_ELEMENTS[step];
    const found =
      counted.get(step) ??
      rec.items.filter((i) => i.status !== 'missing' && stepOfElement(i.elementId) === step).length;
    const failure = rec.failures.find((f) => f.group === step) ?? null;
    const row = { step, name: STEP_NAMES[step], found, total: ids.length, live: null, failure };

    let state: RowState;
    if (running && retrying.has(step)) {
      state = 'now';
    } else if (failure || phase.get(step) === 'failed') {
      state = 'failed';
    } else if (
      rec.status === 'done' ||
      phase.get(step) === 'done' ||
      LATER[step].some((s) => seen.has(s)) ||
      (ids.length > 0 && found >= ids.length)
    ) {
      state = 'done';
    } else if (!running) {
      state = 'stopped';
    } else {
      state = seen.has(step) ? 'now' : 'wait';
    }
    return { ...row, state, live: state === 'now' ? liveLine(step, details, rec) : null };
  });
}
