import { describe, expect, it } from 'vitest'
import { getProductCategory } from './productCategories'

describe('product category presentation', () => {
  it('uses the vegetables icon group for vegetables and the fruit group for fruit', () => {
    expect(getProductCategory('Овощи и зелень').key).toBe('vegetables')
    expect(getProductCategory('Фрукты').label).toBe('Фрукты и ягоды')
  })

  it('maps legacy produce and dairy labels into their standard groups', () => {
    expect(getProductCategory('Овощи').label).toBe('Овощи и зелень')
    expect(getProductCategory('Молочные').label).toBe('Молочные продукты')
  })

  it('merges legacy pantry labels into one display category', () => {
    expect(getProductCategory('Бакалея').key).toBe('pantry')
    expect(getProductCategory('Соусы и приправы').label).toBe('Бакалея и соусы')
  })

  it('keeps eggs distinct and maps unknown categories to a neutral group', () => {
    expect(getProductCategory('Яйца').key).toBe('eggs')
    expect(getProductCategory('Новая категория').key).toBe('other')
    expect(getProductCategory('Новая категория').rowTintClass).toBe('bg-stone-50')
  })
})
