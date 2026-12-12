import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { RecipeResponse } from '@/types/recipe'
import RecipeCard from './RecipeCard.vue'

const recipe: RecipeResponse = {
  id: 1,
  title: 'Суп',
  description: 'Суп',
  instructions: ['Вскипятить воду'],
  cooking_time_minutes: 20,
  difficulty: 'легко',
  image_url: null,
  is_favorite: false,
  is_personal: false,
  ingredients: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z'
}

describe('RecipeCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function renderCard(props: { savingIngredients?: Array<{ id: number; name: string }> } = {}) {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{
        path: '/recipes/:id',
        name: 'recipe-detail',
        component: { template: '<div />' }
      }]
    })
    await router.push('/recipes/1')
    const app = createSSRApp(RecipeCard, { recipe, ...props })
    app.use(pinia)
    app.use(router)
    return renderToString(app)
  }

  it('links the media and card body to the matching recipe, separate from favorite action', async () => {
    const html = await renderCard()
    const links = [...html.matchAll(/<a\b[^>]*href="\/recipes\/1"[^>]*>([\s\S]*?)<\/a>/g)]

    expect(links).toHaveLength(1)
    expect(links[0][0]).toContain('aria-label="Суп"')
    expect(links[0][1]).toContain('Суп')
    expect(links[0][1]).not.toContain('Добавить в избранное')
    expect(html).toMatch(/<button\b[^>]*aria-label="Добавить в избранное"/)
  })

  it('renders the saving badge with an accessible flame icon and no emoji', async () => {
    const html = await renderCard({ savingIngredients: [{ id: 2, name: 'Молоко' }] })

    expect(html).toContain('lucide-flame-icon')
    expect(html).toContain('Спасает Молоко')
    expect(html).not.toContain('🔥')
  })
})
