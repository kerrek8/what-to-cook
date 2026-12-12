import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import ProfileView from './ProfileView.vue'

describe('ProfileView guest history entry', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps guest login and registration in the banner, not in cooking history', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/profile', component: ProfileView },
        { path: '/login', component: { template: '<div />' } },
        { path: '/register', component: { template: '<div />' } }
      ]
    })
    const app = createSSRApp(ProfileView)
    app.use(pinia)
    app.use(router)

    const html = await renderToString(app)

    expect(html.match(/href="\/login"/g) ?? []).toHaveLength(1)
    expect(html).toContain('Регистрация')
    expect(html).toContain('Войдите, чтобы сохранять историю готовки')
    expect(html).not.toContain('href="/profile/history"')
  })
})
