import { describe, it, expect, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import fs from 'fs'
import path from 'path'
import RecipeCard from './RecipeCard.vue'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@/stores/recipe', () => ({
  useRecipeStore: () => ({ toggleFavorite: vi.fn() }),
}))

describe('RecipeCard Match Count Display', () => {
  const filePath = path.resolve(__dirname, 'RecipeCard.vue')
  const content = fs.readFileSync(filePath, 'utf-8')

  it('displays ingredient match ratio as available_count/total_ingredients instead of percentage', () => {
    expect(content).toContain('matchItem.available_count')
    expect(content).toContain('matchItem.total_ingredients')
    expect(content).not.toContain('matchItem.match_percentage }}%')
    expect(content).not.toContain('matchItem.match_percentage}%')
  })

  it('safely handles null missing_ingredients without throwing TypeError on .length', () => {
    expect(content).toContain('missing_ingredients?.length')
    expect(content).not.toContain('props.matchItem.missing_ingredients.length')
  })

  it('uses an accessible Lucide flame icon for saving ingredients', () => {
    expect(content).toContain('import { Clock, ChefHat, Flame, Heart }')
    expect(content).toContain('<Flame :size="14" aria-hidden="true" />')
    expect(content).not.toContain('🔥')
  })

  it('renders the flame icon and Russian saving badge text without the removed emoji', async () => {
    const app = createSSRApp(RecipeCard, {
      recipe: { id: 1, title: 'Суп', description: 'Суп', difficulty: 'easy', cooking_time_minutes: 20, image_url: null, is_favorite: false },
      savingIngredients: [{ id: 2, name: 'Молоко' }],
    })
    const html = await renderToString(app)
    expect(html).toContain('lucide-flame-icon')
    expect(html).toContain('Спасает Молоко')
    expect(html).not.toContain('🔥')
  })
})
