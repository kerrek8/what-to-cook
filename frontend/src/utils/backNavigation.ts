import type { RouteRecordName } from 'vue-router'

export type BackNavigationTarget =
  | { type: 'back' }
  | { type: 'push'; path: string }

export function getBackNavigationTarget(
  routeName: RouteRecordName | null,
  previousPath: string | null | undefined
): BackNavigationTarget {
  if (previousPath) return { type: 'back' }
  if (routeName === 'recipe-detail' || routeName === 'recipe-create') {
    return { type: 'push', path: '/recipes' }
  }
  return { type: 'push', path: '/profile' }
}
