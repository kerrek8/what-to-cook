import { describe, expect, it } from 'vitest'
import { getBackNavigationTarget } from './backNavigation'

describe('getBackNavigationTarget', () => {
  it('uses browser history when the current route has a previous entry', () => {
    expect(getBackNavigationTarget('recipe-create', '/recipes')).toEqual({ type: 'back' })
  })

  it('returns to recipes on direct recipe-form or detail entry', () => {
    expect(getBackNavigationTarget('recipe-create', null)).toEqual({ type: 'push', path: '/recipes' })
    expect(getBackNavigationTarget('recipe-detail', null)).toEqual({ type: 'push', path: '/recipes' })
  })
})
