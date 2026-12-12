import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ShoppingView from './ShoppingView.vue'
import { useShoppingStore } from '@/stores/shopping'
import fs from 'fs'
import path from 'path'

describe('ShoppingView Transfer-to-Fridge Regression Checks', () => {
  const filePath = path.resolve(__dirname, 'ShoppingView.vue')
  const content = fs.readFileSync(filePath, 'utf-8')

  it('opens prefilled AddProductSheet queue in onQuickTransferAll instead of bypassing the form', () => {
    const quickTransferMatch = content.match(/function onQuickTransferAll\(\)[\s\S]*?\n\}/)
    expect(quickTransferMatch).not.toBeNull()
    const body = quickTransferMatch![0]

    expect(body).toContain('transferQueue.value')
    expect(body).toContain('showTransferSheet.value = true')
    expect(body).not.toContain('transferBoughtToInventory')
  })

  it('binds AddProductSheet with initialItem and keepOpenOnSubmit for multi-item transfer', () => {
    expect(content).toContain(':initial-item="transferInitialData"')
    expect(content).toContain(':keep-open-on-submit="currentTransferIndex < transferQueue.length - 1"')
    expect(content).toContain('@add="onConfirmTransferItem"')
  })
})
describe('ShoppingView empty state', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('offers one add-item action and keeps the floating action available', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined
    })
    const pinia = createPinia()
    setActivePinia(pinia)
    const shopping = useShoppingStore()
    shopping.items = []
    const app = createSSRApp(ShoppingView)
    app.use(pinia)

    const html = await renderToString(app)

    expect(html.match(/Добавить товар/g)).toHaveLength(1)
  })
})
