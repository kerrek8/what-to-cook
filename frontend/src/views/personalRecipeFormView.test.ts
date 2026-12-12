import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import PersonalRecipeFormView from './PersonalRecipeFormView.vue'
import { useCookingTimerStore } from '@/stores/cookingTimer'

async function renderForm(timerRunning: boolean) {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  useCookingTimerStore(pinia).isRunning = timerRunning
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/recipes/new', component: PersonalRecipeFormView }]
  })
  await router.push('/recipes/new')
  const app = createSSRApp(PersonalRecipeFormView)
  app.use(pinia)
  app.use(router)
  return renderToString(app)
}

describe('PersonalRecipeFormView save action spacing', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reserves the tab bar and timer space below one submit action', async () => {
    const normalHtml = await renderForm(false)
    const timerHtml = await renderForm(true)

    expect(normalHtml).toContain('pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))]')
    expect(timerHtml).toContain('pb-[calc(9rem+env(safe-area-inset-bottom,0px))]')
    expect(normalHtml.match(/type="submit"/g)).toHaveLength(1)
    expect(timerHtml.match(/type="submit"/g)).toHaveLength(1)
  })
})
