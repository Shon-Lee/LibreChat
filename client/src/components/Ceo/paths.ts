/** Single source of truth for the user-facing product name (switchable to 'CEO OS' in one edit). */
export const CEO_PRODUCT_NAME = 'Sổ Điều Hành';

/** The two screens: /chat (Trò chuyện) and /plan (Kế hoạch & Bản lưu, four inline views). */
export const ARTIFACT_PARAM = 'artifact';

export function chatPath(threadId?: string, artifactId?: string): string {
  if (!threadId) {
    return '/chat';
  }
  const base = `/chat/${encodeURIComponent(threadId)}`;
  return artifactId ? `${base}?${ARTIFACT_PARAM}=${encodeURIComponent(artifactId)}` : base;
}

export type PlanViewKey = 'plan' | 'week' | 'org' | 'library';

export const PLAN_PATHS: Record<PlanViewKey, string> = {
  plan: '/plan',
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

/** Reads the CEO OS screen from the URL; unknown sub-paths fall back to the screen's default. */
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
    if (view === 'week' || view === 'org') {
      return { screen: 'plan', view };
    }
    return { screen: 'plan', view: 'plan' };
  }
  return { screen: 'chat', threadId: parts[1] ? decodeURIComponent(parts[1]) : undefined };
}
