/**
 * Routes that take over the main area with their own full-page layout, so the
 * expandable side panel stays collapsed and the rail marks the route's link active.
 */
const FULL_PAGE_ROUTES = [
  { id: 'insights', prefix: '/insights' },
  { id: 'strategy', prefix: '/strategy' },
  { id: 'chat', prefix: '/chat' },
  { id: 'plan', prefix: '/plan' },
] as const;

export type FullPageRouteId = (typeof FULL_PAGE_ROUTES)[number]['id'];

/** True when `pathname` is `base` itself or a sub-path of it (`/strategy`, `/strategy/x`, not `/strategy-old`). */
export function isUnderPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function getFullPageRouteId(pathname: string): FullPageRouteId | undefined {
  return FULL_PAGE_ROUTES.find((route) => isUnderPath(pathname, route.prefix))?.id;
}
