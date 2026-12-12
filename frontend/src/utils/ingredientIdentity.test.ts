import { describe, expect, it } from 'vitest'
import {
  findPossibleIngredientCandidate,
  ingredientNameKey,
  normalizeIngredientName,
  sameIngredientIdentity,
  sameIngredientName
} from './ingredientIdentity'

describe('ingredient identity', () => {
  it('normalizes case, ё, compatibility characters, punctuation, and whitespace', () => {
    expect(normalizeIngredientName('  Ёлка—  МОЛОКО  ')).toBe('елка молоко')
  })

  it('compares full Snowball-stemmed token multisets without dropping modifiers', () => {
    expect(ingredientNameKey('Куриное яйцо')).toEqual(['курин', 'яйц'])
    expect(sameIngredientName('яйцо', 'яйца')).toBe(true)
    expect(sameIngredientName('куриное яйцо', 'яйца куриные')).toBe(true)
    expect(sameIngredientName('сельдь', 'сельдь в томате')).toBe(false)
    expect(sameIngredientName('яйцо 2', 'яйцо 3')).toBe(false)
    expect(sameIngredientName('без молока', 'молоко')).toBe(false)
  })

  it('matches equal selected catalog ids even when their names differ', () => {
    expect(sameIngredientIdentity(12, 'яйца куриные', 12, 'яйцо')).toBe(true)
    expect(sameIngredientIdentity(12, 'яйца куриные', 17, 'яйцо')).toBe(false)
  })

  it('preserves stopwords and repeated ingredient words', () => {
    expect(ingredientNameKey('яйцо или яйцо')).toEqual(['или', 'яйц', 'яйц'])
    expect(sameIngredientName('яйцо яйцо', 'яйцо')).toBe(false)
    expect(sameIngredientName('яйцо или куриное', 'куриное яйцо')).toBe(false)
  })

  it('suggests one stocked strict-subset candidate before a one-edit typo', () => {
    expect(
      findPossibleIngredientCandidate('яйца', [
        { id: 1, name: 'яййа', inStock: true },
        { id: 2, name: 'яйцо куриное', inStock: true }
      ])
    ).toEqual({ id: 2, name: 'яйцо куриное' })
  })

  it('detects one substitution or adjacent transposition in a four-letter word', () => {
    expect(
      findPossibleIngredientCandidate('яййа', [{ id: 1, name: 'яйца', inStock: true }])
    ).toEqual({ id: 1, name: 'яйца' })
    expect(
      findPossibleIngredientCandidate('молоко', [{ id: 2, name: 'молкоо', inStock: true }])
    ).toEqual({ id: 2, name: 'молкоо' })
  })

  it('does not suggest exact, out-of-stock, excluded, numeric-conflict, or functional-word-only matches', () => {
    expect(
      findPossibleIngredientCandidate('яйцо', [{ id: 1, name: 'яйца', inStock: true }])
    ).toBeNull()
    expect(
      findPossibleIngredientCandidate('сельдь', [
        { id: 1, name: 'сельдь в томате', inStock: false },
        { id: 2, name: 'сельдь в масле', inStock: true, excluded: true }
      ])
    ).toBeNull()
    expect(
      findPossibleIngredientCandidate('яйцо 2', [
        { id: 1, name: 'яйцо 3', inStock: true }
      ])
    ).toBeNull()
    expect(
      findPossibleIngredientCandidate('с мясом', [
        { id: 1, name: 'с рыбой', inStock: true }
      ])
    ).toBeNull()
  })

  it('uses stable ingredient id to break ties between equally ranked candidates', () => {
    expect(
      findPossibleIngredientCandidate('сельдь', [
        { id: 9, name: 'сельдь в масле', inStock: true },
        { id: 4, name: 'сельдь в масле', inStock: true }
      ])?.id
    ).toBe(4)
  })
})
