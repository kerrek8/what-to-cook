import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import 'fake-indexeddb/auto'
import { useRecipeStore } from './recipe'
import { useInventoryStore } from './inventory'
import { useAuthStore } from './auth'
import * as recipeApi from '@/api/recipe'
import type { RecipeResponse, RecipeMatchItem } from '@/types/recipe'

const storage: Record<string, string> = {}
const mockLocalStorage = {
  getItem: (key: string) => storage[key] ?? null,
  setItem: (key: string, val: string) => {
    storage[key] = String(val)
  },
  removeItem: (key: string) => {
    delete storage[key]
  },
  clear: () => {
    Object.keys(storage).forEach((k) => delete storage[k])
  },
  key: (i: number) => Object.keys(storage)[i] ?? null,
  length: 0
}

Object.defineProperty(globalThis, 'localStorage', {
  value: mockLocalStorage,
  writable: true
})

vi.mock('@/api/recipe', () => ({
  getRecipesApi: vi.fn(),
  getRecipeByIdApi: vi.fn(),
  getFavoriteRecipesApi: vi.fn(),
  matchRecipesApi: vi.fn(),
  addFavoriteApi: vi.fn(),
  removeFavoriteApi: vi.fn(),
  addMissingIngredientsToShoppingListApi: vi.fn()
}))

const mockRecipe: RecipeResponse = {
  id: 1,
  title: 'Омлет с сыром и томатами',
  description: 'Вкусный быстрый завтрак',
  instructions: ['Взбейте яйца', 'Нарежьте томаты', 'Жарьте 10 минут на сковороде'],
  cooking_time_minutes: 15,
  difficulty: 'легко',
  is_favorite: false,
  is_personal: false,
  ingredients: [
    {
      id: 1,
      ingredient_id: 10,
      name: 'Томаты',
      category: 'Овощи',
      amount: 2,
      unit: 'шт',
      criticality: 'основной',
      is_pantry_essential: false
    },
    {
      id: 2,
      ingredient_id: 11,
      name: 'Яйца',
      category: 'Молочные продукты',
      amount: 3,
      unit: 'шт',
      criticality: 'основной',
      is_pantry_essential: false
    }
  ],
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z'
}

const mockMatchItem: RecipeMatchItem = {
  recipe: mockRecipe,
  match_percentage: 100,
  total_ingredients: 2,
  available_count: 2,
  possible_count: 0,
  used_ingredients: mockRecipe.ingredients || [],
  missing_ingredients: [],
  can_cook_now: true
}

describe('useRecipeStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('initially has empty recipes and default filters', () => {
    const store = useRecipeStore()
    expect(store.matchedRecipes).toHaveLength(0)
    expect(store.allRecipes).toHaveLength(0)
    expect(store.currentRecipe).toBeNull()
    expect(store.activeTab).toBe('match')
    expect(store.timeFilter).toBe(0)
    expect(store.difficultyFilter).toBe('all')
  })

  it('loads all recipes successfully', async () => {
    vi.mocked(recipeApi.getRecipesApi).mockResolvedValueOnce({
      items: [mockRecipe],
      total: 1
    })

    const store = useRecipeStore()
    await store.loadAllRecipes(1)

    expect(store.allRecipes).toHaveLength(1)
    expect(store.allRecipes[0].title).toBe('Омлет с сыром и томатами')
  })

  it('filters recipes by search query, time, and difficulty', () => {
    const store = useRecipeStore()
    store.allRecipes = [
      mockRecipe,
      {
        ...mockRecipe,
        id: 2,
        title: 'Борщ домашний',
        cooking_time_minutes: 65,
        difficulty: 'сложно'
      }
    ]

    expect(store.filteredAllRecipes).toHaveLength(2)

    store.searchQuery = 'борщ'
    expect(store.filteredAllRecipes).toHaveLength(1)
    expect(store.filteredAllRecipes[0].id).toBe(2)

    store.searchQuery = ''
    store.timeFilter = 15
    expect(store.filteredAllRecipes).toHaveLength(1)
    expect(store.filteredAllRecipes[0].id).toBe(1)

    store.timeFilter = 0
    store.difficultyFilter = 'сложно'
    expect(store.filteredAllRecipes).toHaveLength(1)
    expect(store.filteredAllRecipes[0].id).toBe(2)
  })

  it('toggles favorite state and calls favorite API', async () => {
    vi.mocked(recipeApi.addFavoriteApi).mockResolvedValueOnce()
    vi.mocked(recipeApi.removeFavoriteApi).mockResolvedValueOnce()

    const store = useRecipeStore()
    store.allRecipes = [{ ...mockRecipe, is_favorite: false }]

    await store.toggleFavorite(1)
    expect(store.allRecipes[0].is_favorite).toBe(true)
    expect(recipeApi.addFavoriteApi).toHaveBeenCalledWith(1)

    await store.toggleFavorite(1)
    expect(store.allRecipes[0].is_favorite).toBe(false)
    expect(recipeApi.removeFavoriteApi).toHaveBeenCalledWith(1)
  })

  it('identifies only non-expired ingredients that save products from inventory', async () => {
    const store = useRecipeStore()
    const inventoryStore = useInventoryStore()

    const toLocalDateStr = (date: Date) =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    const todayDate = new Date()
    const yesterdayDate = new Date()
    yesterdayDate.setDate(yesterdayDate.getDate() - 1)

    inventoryStore.items = [
      {
        id: 1,
        serverId: null,
        ingredientId: 10,
        name: 'Томаты',
        category: 'Овощи',
        amount: 2,
        unit: 'шт',
        approximateQuantity: null,
        expirationDate: toLocalDateStr(todayDate),
        synced: 1,
        updatedAt: '2026-11-01'
      },
      {
        id: 2,
        serverId: null,
        ingredientId: 10,
        name: 'Вчерашние томаты',
        category: 'Овощи',
        amount: 2,
        unit: 'шт',
        approximateQuantity: null,
        expirationDate: toLocalDateStr(yesterdayDate),
        synced: 1,
        updatedAt: '2026-11-01'
      }
    ]

    const saving = store.getSavingIngredients(mockRecipe.ingredients)
    expect(saving).toHaveLength(1)
    expect(saving[0].name).toBe('Томаты')
    expect(saving.map((item) => item.name)).not.toContain('Вчерашние томаты')

    expect(store.getSavingIngredients([
      {
        id: 3,
        ingredient_id: 11,
        name: 'Томаты в собственном соку',
        category: 'Овощи',
        criticality: 'основной',
        is_pantry_essential: false
      }
    ])).toHaveLength(0)
    expect(store.getSavingIngredients([
      {
        id: 4,
        ingredient_id: 10,
        name: 'Помидоры',
        category: 'Овощи',
        criticality: 'основной',
        is_pantry_essential: false
      }
    ])).toHaveLength(1)
  })

  it('appends recipes when append is true and resets when append is false', async () => {
    const recipe2 = { ...mockRecipe, id: 2, title: 'Суп куриный' }
    vi.mocked(recipeApi.getRecipesApi)
      .mockResolvedValueOnce({
        items: [mockRecipe],
        total: 2
      })
      .mockResolvedValueOnce({
        items: [recipe2],
        total: 2
      })

    const store = useRecipeStore()
    expect(store.hasMoreRecipes).toBe(false)

    await store.loadAllRecipes(1, false)
    expect(store.allRecipes).toHaveLength(1)
    expect(store.allRecipes[0].id).toBe(1)
    expect(store.hasMoreRecipes).toBe(true)

    await store.loadAllRecipes(2, true)
    expect(store.allRecipes).toHaveLength(2)
    expect(store.allRecipes[1].id).toBe(2)
    expect(store.hasMoreRecipes).toBe(false)

    vi.mocked(recipeApi.getRecipesApi).mockResolvedValueOnce({
      items: [mockRecipe],
      total: 2
    })
    await store.loadAllRecipes(1, false)
    expect(store.allRecipes).toHaveLength(1)
  })

  it('tracks isAllRecipesLoading state correctly', async () => {
    let resolveApi: (value: any) => void = () => {}
    const pendingPromise = new Promise((resolve) => {
      resolveApi = resolve
    })
    vi.mocked(recipeApi.getRecipesApi).mockReturnValueOnce(pendingPromise as any)

    const store = useRecipeStore()
    expect(store.isAllRecipesLoading).toBe(false)
    expect(store.isLoading).toBe(false)

    const loadPromise = store.loadAllRecipes(1, false)
    expect(store.isAllRecipesLoading).toBe(true)
    expect(store.isLoading).toBe(true)

    resolveApi({ items: [mockRecipe], total: 1 })
    await loadPromise

    expect(store.isAllRecipesLoading).toBe(false)
    expect(store.isLoading).toBe(false)
  })

  it('filters out matched recipes with match_percentage < 50 (includes at least 50% e.g. 1/2)', () => {
    const store = useRecipeStore()
    const recipeA: RecipeResponse = { ...mockRecipe, id: 101, title: 'Рецепт 100%' }
    const recipeB: RecipeResponse = { ...mockRecipe, id: 102, title: 'Рецепт 61%' }
    const recipeC: RecipeResponse = { ...mockRecipe, id: 103, title: 'Рецепт 50%' }
    const recipeD: RecipeResponse = { ...mockRecipe, id: 104, title: 'Рецепт 40%' }

    store.matchedRecipes = [
      { ...mockMatchItem, recipe: recipeA, match_percentage: 100, total_ingredients: 10, available_count: 10, possible_count: 0 },
      { ...mockMatchItem, recipe: recipeB, match_percentage: 61, total_ingredients: 100, available_count: 61, possible_count: 0 },
      { ...mockMatchItem, recipe: recipeC, match_percentage: 50, total_ingredients: 2, available_count: 1, possible_count: 0 },
      { ...mockMatchItem, recipe: recipeD, match_percentage: 40, total_ingredients: 10, available_count: 4, possible_count: 0 }
    ]

    expect(store.filteredMatchedRecipes).toHaveLength(3)
    expect(store.filteredMatchedRecipes.map((item) => item.recipe.id)).toEqual([101, 102, 103])
  })

  it('syncs favorite state across matchedRecipes, allRecipes, and favoriteCatalog', async () => {
    vi.mocked(recipeApi.addFavoriteApi).mockResolvedValueOnce(undefined)

    const authStore = useAuthStore()
    authStore.accessToken = 'test-token'
    authStore.user = {
      id: 'u1',
      email: 'test@example.com',
      name: 'Test',
      excludedIngredientIds: [],
      pantryIngredientIds: [],
      createdAt: ''
    }

    const store = useRecipeStore()
    store.matchedRecipes = [{ ...mockMatchItem, recipe: { ...mockRecipe, is_favorite: false } }]
    store.allRecipes = [{ ...mockRecipe, is_favorite: false }]
    await store.toggleFavorite(1)

    expect(store.matchedRecipes[0].recipe.is_favorite).toBe(true)
    expect(store.allRecipes[0].is_favorite).toBe(true)
    expect(store.favoriteRecipes.some((r) => r.id === 1)).toBe(true)
  })

  it('re-fetches matched recipes when inventoryVersion changes after adding a product', async () => {
    const authStore = useAuthStore()
    authStore.accessToken = 'test-token'
    authStore.user = {
      id: 'u1',
      email: 'test@example.com',
      name: 'Test',
      excludedIngredientIds: [],
      pantryIngredientIds: [],
      createdAt: ''
    }

    vi.mocked(recipeApi.matchRecipesApi)
      .mockResolvedValueOnce({
        items: [{ ...mockMatchItem, match_percentage: 50, available_count: 1 }],
        total: 1
      })
      .mockResolvedValueOnce({
        items: [{ ...mockMatchItem, match_percentage: 100, available_count: 2 }],
        total: 1
      })

    const invStore = useInventoryStore()
    const recStore = useRecipeStore()

    await recStore.loadMatchedRecipes()
    expect(recStore.matchedRecipes[0].match_percentage).toBe(50)

    await invStore.addItem({ name: 'Яйца', category: 'Молочные продукты' })
    await recStore.loadMatchedRecipes()

    expect(recipeApi.matchRecipesApi).toHaveBeenCalledTimes(2)
    expect(recStore.matchedRecipes[0].match_percentage).toBe(100)
  })
})
