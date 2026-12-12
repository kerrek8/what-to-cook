import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppHeader from './AppHeader.vue'

describe('AppHeader recipe creation back button', () => {
  it('shows the shared back button on the personal recipe form route', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/recipes/new', name: 'recipe-create', component: { template: '<div />' }, meta: { title: 'Новый рецепт' } }]
    })
    await router.push('/recipes/new')
    const app = createSSRApp(AppHeader)
    app.use(router)

    const html = await renderToString(app)

    expect(html).toContain('aria-label="Назад"')
    expect(html).toMatch(/<button\b[^>]*class="[^"]*min-h-11 min-w-11[^"]*"/)
    expect(html).toContain('Новый рецепт')
  })
})
