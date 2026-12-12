import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it } from 'vitest'
import ProductCard from './ProductCard.vue'

function dateOffset(days: number) {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

async function renderItem(item: {
  id: number
  name: string
  category: string
  expirationDate?: string
}) {
  return renderToString(createSSRApp(ProductCard, {
    item: {
      ...item,
      amount: 1,
      unit: 'шт',
      isPantryEssential: false,
      synced: 1,
      updatedAt: new Date().toISOString()
    }
  }))
}

describe('ProductCard', () => {
  it.each([
    ['none', undefined, 'calendar-off', 'Без срока'],
    ['fresh', dateOffset(10), 'circle-check', 'Годен еще'],
    ['warning', dateOffset(1), 'clock3', 'Остался 1 день'],
    ['danger', dateOffset(-1), 'triangle-alert', 'Истек']
  ])('renders the %s status icon and label', async (_status, expirationDate, iconName, label) => {
    const html = await renderItem({
      id: 1,
      name: 'Молоко',
      category: 'Молочные',
      expirationDate
    })

    expect(html).toContain(`lucide-${iconName}-icon`)
    expect(html).toContain(label)
  })

  it.each([
    ['Картофель', 'Овощи и зелень', 'bg-green-50', 'carrot'],
    ['Яблоко', 'Фрукты и ягоды', 'bg-rose-50', 'apple'],
    ['Кефир', 'Молочные продукты', 'bg-blue-50', 'milk']
  ])('renders %s with its group tint and icon', async (name, category, tint, iconName) => {
    const html = await renderItem({ id: 1, name, category })

    expect(html).toContain(tint)
    expect(html).toContain(`lucide-${iconName}-icon`)
    expect(html).toContain(category)
  })

  it('keeps the vegetables row tint and category icon when freshness changes', async () => {
    const freshHtml = await renderItem({
      id: 1,
      name: 'Картофель',
      category: 'Овощи и зелень',
      expirationDate: dateOffset(10)
    })
    const expiredHtml = await renderItem({
      id: 2,
      name: 'Картофель',
      category: 'Овощи и зелень',
      expirationDate: dateOffset(-1)
    })

    expect(freshHtml).toContain('bg-green-50')
    expect(expiredHtml).toContain('bg-green-50')
    expect(freshHtml).toContain('lucide-carrot-icon')
    expect(expiredHtml).toContain('lucide-carrot-icon')
    expect(freshHtml).toContain('Годен еще')
    expect(expiredHtml).toContain('Истек')
  })

  it('exposes an accessible card and a separate freshness status', async () => {
    const html = await renderItem({ id: 1, name: 'Молоко', category: 'Молочные' })

    expect(html).toContain('role=\"button\"')
    expect(html).toContain('aria-expanded=\"false\"')
    expect(html).toContain('role=\"status\"')
    expect(html).toContain('aria-label=\"Без срока\"')
  })
})
