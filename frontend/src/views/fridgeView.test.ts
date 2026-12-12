import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import FridgeView from './FridgeView.vue'
import { useInventoryStore } from '@/stores/inventory'

describe('FridgeView empty state', () => {
  function createFridge() {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const inventory = useInventoryStore()
    inventory.items = []
    inventory.searchQuery = ''
    inventory.activeCategory = 'all'
    const app = createSSRApp(FridgeView)
    app.use(pinia)
    return { app, inventory }
  }

  it('offers one add-product action when the fridge is empty', async () => {
    const { app } = createFridge()
    const html = await renderToString(app)

    expect(html).toContain('В холодильнике пока пусто')
    expect(html.match(/Добавить продукт/g)).toHaveLength(1)
  })

  it('keeps the active-category empty message and filter reset', async () => {
    const { app, inventory } = createFridge()
    inventory.activeCategory = 'Овощи и зелень'
    const html = await renderToString(app)

    expect(html).toContain('В категории «Овощи и зелень» пока нет продуктов')
    expect(html).toContain('Все категории')
    expect(html.match(/Добавить продукт/g)).toHaveLength(1)
  })

  it('keeps the empty-search message without adding a middle action', async () => {
    const { app, inventory } = createFridge()
    inventory.searchQuery = 'яблоко'
    const html = await renderToString(app)

    expect(html).toContain('Ничего не найдено')
    expect(html.match(/Добавить продукт/g)).toHaveLength(1)
  })
})
