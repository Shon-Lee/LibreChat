/** Single source of truth for the user-facing product name (switchable to 'CEO OS' in one edit). */
export const CEO_PRODUCT_NAME = 'Sổ Điều Hành';

/** The screens: /chat (Trò chuyện và Dữ liệu) and /plan/* (Hôm nay, Tăng trưởng, Rò rỉ, AOP, plus legacy detail views). */
export const ARTIFACT_PARAM = 'artifact';
/** Right-hand live stage showing one strategy canvas block (market | swot | options) beside the chat. */
export const STAGE_PARAM = 'stage';

export function stagePath(threadId: string, block: string): string {
  return `/chat/${encodeURIComponent(threadId)}?${STAGE_PARAM}=${encodeURIComponent(block)}`;
}

export function chatPath(threadId?: string, artifactId?: string): string {
  if (!threadId) {
    return '/chat';
  }
  const base = `/chat/${encodeURIComponent(threadId)}`;
  return artifactId ? `${base}?${ARTIFACT_PARAM}=${encodeURIComponent(artifactId)}` : base;
}

export type PlanViewKey =
  | 'today'
  | 'growth'
  | 'leaks'
  | 'aop'
  | 'strategy'
  | 'plan'
  | 'flows'
  | 'week'
  | 'org'
  | 'library';

export const PLAN_PATHS: Record<PlanViewKey, string> = {
  today: '/plan/today',
  growth: '/plan/growth',
  leaks: '/plan/leaks',
  aop: '/plan/aop',
  strategy: '/plan/strategy',
  plan: '/plan/board',
  flows: '/plan/flows',
  week: '/plan/week',
  org: '/plan/org',
  library: '/plan/library',
};

export function libraryDocPath(docId: string): string {
  return `${PLAN_PATHS.library}/${encodeURIComponent(docId)}`;
}

export type CeoRoute =
  | { screen: 'chat'; threadId?: string }
  | { screen: 'plan'; view: PlanViewKey; docId?: string };

/** Reads the CEO OS screen from the URL; /plan defaults to the unified 'today' workspace. */
export function parseRoute(pathname: string): CeoRoute {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'plan') {
    const view = parts[1];
    if (view === 'library') {
      return {
        screen: 'plan',
        view: 'library',
        docId: parts[2] ? decodeURIComponent(parts[2]) : undefined,
      };
    }
    if (view === 'today' || view === 'growth' || view === 'leaks' || view === 'aop') {
      return { screen: 'plan', view };
    }
    if (view === 'board') {
      return { screen: 'plan', view: 'plan' };
    }
    if (view === 'strategy' || view === 'flows' || view === 'week' || view === 'org') {
      return { screen: 'plan', view };
    }
    return { screen: 'plan', view: 'today' };
  }
  return { screen: 'chat', threadId: parts[1] ? decodeURIComponent(parts[1]) : undefined };
}
