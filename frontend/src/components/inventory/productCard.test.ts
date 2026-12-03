import { describe, it, expect } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import fs from 'fs'
import path from 'path'
import ProductCard from './ProductCard.vue'

function dateOffset(days: number) {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

describe('ProductCard Tailwind Implementation', () => {
  const filePath = path.resolve(__dirname, 'ProductCard.vue')
  const content = fs.readFileSync(filePath, 'utf-8')

  it('does not contain any van- components', () => {
    expect(content).not.toContain('van-swipe-cell')
    expect(content).not.toContain('van-button')
    expect(content).not.toContain('van-icon')
    expect(content).not.toContain("from 'vant'")
  })

  it('emits edit and delete events and handles card tap', () => {
    expect(content).toContain("emit('edit', props.item)")
    expect(content).toContain("emit('delete', props.item.id)")
    expect(content).toContain('onCardClick')
  })

  it('renders freshness badge and category icon', () => {
    expect(content).toContain('getCategoryIcon')
    expect(content).toContain('freshness')
  })

  it('provides accessible role and semantic freshness icon contract', () => {
    expect(content).toContain('role="button"')
    expect(content).toContain('aria-expanded')
    expect(content).toContain('freshnessIcons')
    expect(content).toContain('none: CalendarOff')
    expect(content).toContain('fresh: CheckCircle2')
    expect(content).toContain('warning: Clock3')
    expect(content).toContain('danger: AlertTriangle')
    expect(content).toContain('aria-hidden="true"')
    expect(content).not.toMatch(/[⚠️⏳✓]/)
  })

  it.each([
    ['none', undefined, 'calendar-off', 'Без срока'],
    ['fresh', dateOffset(10), 'circle-check', 'Годен еще'],
    ['warning', dateOffset(1), 'clock3', 'Остался 1 день'],
    ['danger', dateOffset(-1), 'triangle-alert', 'Истек'],
  ])('renders the %s status icon and Russian label', async (_status, expirationDate, iconName, label) => {
    const app = createSSRApp(ProductCard, {
      item: { id: 1, name: 'Молоко', category: 'Молочные', amount: 1, unit: 'л', expirationDate },
    })
    const html = await renderToString(app)
    expect(html).toContain(`<svg`)
    expect(html).toContain(`lucide-${iconName}-icon`)
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain(label)
    expect(html).not.toMatch(/[⚠️⏳✓]/)
  })
})
