import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { describe, expect, it } from 'vitest'
import type { Ingredient } from '@/types/api'
import IngredientNameInput from './IngredientNameInput.vue'

describe('IngredientNameInput', () => {
  it('keeps suggestions closed until the user focuses or edits the field', async () => {
    const ingredient: Ingredient = {
      id: 1,
      name: 'яйца куриные',
      category: 'Яйца',
      defaultUnit: 'шт',
      isPantryEssential: false
    }
    const html = await renderToString(createSSRApp(IngredientNameInput, {
      id: 'test-ingredient-name',
      modelValue: 'яйцо',
      items: [ingredient]
    }))

    expect(html).toContain('role="combobox"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('яйца куриные')
  })
})
