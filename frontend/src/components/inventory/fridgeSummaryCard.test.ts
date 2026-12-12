import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it } from 'vitest'
import FridgeSummaryCard from './FridgeSummaryCard.vue'

describe('FridgeSummaryCard', () => {
  it('renders complete filter names without counts and selects only the active filter', async () => {
    const app = createSSRApp(FridgeSummaryCard, { activeFilter: 'expiring' })
    const html = await renderToString(app)
    const buttons = [...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)]
    const labels = buttons.map(([, content]) =>
      content.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, '').trim()
    )
    const selectedButton = buttons.find(([button]) => button.includes('aria-pressed="true"'))

    expect(labels).toEqual(['Всего', 'Истекает', 'Просрочено'])
    expect(buttons.filter(([button]) => button.includes('aria-pressed="true"'))).toHaveLength(1)
    expect(selectedButton?.[1]).toContain('Истекает')
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(3)
  })
})
