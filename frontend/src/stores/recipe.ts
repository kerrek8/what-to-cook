import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import type {
  RecipeResponse,
  RecipeMatchItem,
  RecipeIngredientResponse,
  AddFromRecipeRequest,
  RecipeQuery
} from '@/types/recipe'
import {
  getRecipesApi,
  getRecipeByIdApi,
  getFavoriteRecipesApi,
  getMyRecipesApi,
  matchRecipesApi,
  addFavoriteApi,
  removeFavoriteApi,
  addMissingIngredientsToShoppingListApi
} from '@/api/recipe'
import { useAuthStore } from './auth'
import { useInventoryStore } from './inventory'
import { getFreshnessInfo } from '@/utils/freshness'
import { findPossibleIngredientCandidate, sameIngredientIdentity } from '@/utils/ingredientIdentity'
import {
  cacheFavoriteRecipe,
  cacheFavoriteRecipes,
  cachePersonalRecipe,
  cachePersonalRecipes,
  cachePublicRecipe,
  cachePublicRecipes,
  getCachedPersonalRecipe,
  getCachedPersonalRecipes,
  getCachedFavoriteRecipes,
  getCachedPublicRecipe,
  getCachedPublicRecipes,
  removeCachedFavoriteRecipe
} from '@/db'
import { stemmer } from '@orama/stemmers/russian'

export type CookingTimeFilter = 0 | 15 | 30 | 60 | 61

export const useRecipeStore = defineStore('recipe', () => {
  const matchedRecipes = ref<RecipeMatchItem[]>([])
  const lastMatchedInventoryVersion = ref(-1)
  const allRecipes = ref<RecipeResponse[]>([])
  const favoriteCatalog = ref<RecipeResponse[]>([])
  const favoriteResults = ref<RecipeResponse[]>([])
  const myRecipes = ref<RecipeResponse[]>([])
  const mineTotal = ref(0)
  const minePage = ref(1)
  const favoriteIds = ref<Set<number>>(new Set())
  const totalCount = ref(0)
  const page = ref(1)
  const pageSize = 20
  const currentRecipe = ref<RecipeResponse | null>(null)

  const isLoading = ref(false)
  const isAllRecipesLoading = ref(false)
  const isFavoritesLoading = ref(false)
  const isMineLoading = ref(false)
  const favoritesError = ref(false)
  const mineError = ref(false)
  const isMatching = ref(false)
  const isDetailLoading = ref(false)

  const activeTab = ref<'match' | 'all' | 'favorites' | 'mine'>('match')
  const searchQuery = ref('')
  const timeFilter = ref<CookingTimeFilter>(0)
  const difficultyFilter = ref<string>('all')
  const saveExpiringOnly = ref(false)
  let matchRequestVersion = 0
  let allRequestVersion = 0
  let favoritesRequestVersion = 0
  let mineRequestVersion = 0
  let lastMatchedQueryKey = ''
  let detailRequestVersion = 0

  const authStore = useAuthStore()
  const inventoryStore = useInventoryStore()

  const expiringItems = computed(() => {
    return inventoryStore.items.filter((item) => {
      if (item.inStock === false) return false
      const { status } = getFreshnessInfo(item.expirationDate)
      return status === 'warning' || status === 'danger'
    })
  })

  function getSavingIngredients(
    ingredients?: RecipeIngredientResponse[]
  ): Array<{ id: number; name: string }> {
    if (!ingredients || ingredients.length === 0 || expiringItems.value.length === 0) {
      return []
    }

    const saved: Array<{ id: number; name: string }> = []
    for (const exp of expiringItems.value) {
      const found = ingredients.some((ing) =>
        sameIngredientIdentity(ing.ingredient_id, ing.name, exp.ingredientId, exp.name)
      )
      if (found) {
        saved.push({ id: exp.ingredientId ?? exp.id ?? 0, name: exp.name })
      }
    }
    return saved
  }

  function filterMatched(
    recipe: RecipeResponse,
    usedIngredients?: RecipeIngredientResponse[]
  ): boolean {
    if (difficultyFilter.value !== 'all' && recipe.difficulty !== difficultyFilter.value) {
      return false
    }

    if (timeFilter.value === 15 && recipe.cooking_time_minutes > 15) return false
    if (timeFilter.value === 30 && recipe.cooking_time_minutes > 30) return false
    if (timeFilter.value === 60 && recipe.cooking_time_minutes > 60) return false
    if (timeFilter.value === 61 && recipe.cooking_time_minutes <= 60) return false

    if (saveExpiringOnly.value && activeTab.value === 'match') {
      const ingredients = usedIngredients || recipe.ingredients
      if (getSavingIngredients(ingredients).length === 0) return false
    }
    return true
  }

  const searchStops = new Set([
    'а', 'без', 'бы', 'в', 'во', 'для', 'до', 'и', 'из', 'или', 'к', 'как',
    'на', 'над', 'не', 'ни', 'но', 'о', 'об', 'от', 'по', 'под', 'при', 'с',
    'со', 'у', 'через', 'что', 'это'
  ])

  function normalizeSearchText(value: string): string {
    return value.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е').replace(/\s+/gu, ' ').trim()
  }

  function recipeSearchMatches(recipe: RecipeResponse, query: string): boolean {
    const normalizedQuery = normalizeSearchText(query)
    if (!normalizedQuery) return true
    const document = normalizeSearchText([
      recipe.title,
      recipe.description ?? '',
      ...(recipe.ingredients ?? []).map((ingredient) => ingredient.name)
    ].join(' '))
    if (document.includes(normalizedQuery)) return true
    const queryTerms = normalizedQuery.match(/[\p{L}\p{N}]+/gu)?.filter((term) => !searchStops.has(term)) ?? []
    if (queryTerms.length === 0) return false
    const documentTerms = new Set((document.match(/[\p{L}\p{N}]+/gu) ?? []).map(stemmer))
    return queryTerms.every((term) => documentTerms.has(stemmer(term)))
  }

  function currentRecipeQuery(pagination?: { limit: number; offset: number }): RecipeQuery {
    return {
      q: searchQuery.value.trim() || undefined,
      difficulty: difficultyFilter.value !== 'all' ? difficultyFilter.value : undefined,
      max_time: timeFilter.value > 0 && timeFilter.value < 61 ? timeFilter.value : undefined,
      min_time: timeFilter.value === 61 ? 61 : undefined,
      ...pagination
    }
  }

  function currentQueryKey(): string {
    return JSON.stringify(currentRecipeQuery())
  }

  const filteredMatchedRecipes = computed(() => {
    return matchedRecipes.value.filter((item) => {
      const coverage =
        item.total_ingredients === 0
          ? 1
          : (item.available_count + item.possible_count) / item.total_ingredients
      return (
        coverage >= 0.5 &&
        recipeSearchMatches(item.recipe, searchQuery.value) &&
        filterMatched(item.recipe, item.used_ingredients)
      )
    })
  })

  const filteredAllRecipes = computed(() =>
    allRecipes.value.filter(
      (recipe) => recipeSearchMatches(recipe, searchQuery.value) && filterMatched(recipe)
    )
  )
  const visibleAllRecipes = computed(() => filteredAllRecipes.value)
  const totalPages = computed(() => Math.max(1, Math.ceil(totalCount.value / pageSize)))
  const hasMoreRecipes = computed(() => allRecipes.value.length < totalCount.value)
  const hasMoreMineRecipes = computed(() => myRecipes.value.length < mineTotal.value)
  const favoriteRecipes = computed(() =>
    favoriteResults.value.filter(
      (recipe) => recipeSearchMatches(recipe, searchQuery.value) && filterMatched(recipe)
    )
  )


  function syncFavoritesToLists() {
    for (const recipe of allRecipes.value) {
      recipe.is_favorite = favoriteIds.value.has(recipe.id)
    }
    for (const match of matchedRecipes.value) {
      match.recipe.is_favorite = favoriteIds.value.has(match.recipe.id)
    }
    for (const recipe of favoriteCatalog.value) {
      recipe.is_favorite = favoriteIds.value.has(recipe.id)
    }
    for (const recipe of favoriteResults.value) {
      recipe.is_favorite = favoriteIds.value.has(recipe.id)
    }
    for (const recipe of myRecipes.value) {
      recipe.is_favorite = favoriteIds.value.has(recipe.id)
    }
    if (currentRecipe.value) {
      currentRecipe.value.is_favorite = favoriteIds.value.has(currentRecipe.value.id)
    }
  }

  async function loadMatchedRecipes(force = false) {
    if (!authStore.isAuthenticated) {
      matchedRecipes.value = []
      lastMatchedInventoryVersion.value = -1
      lastMatchedQueryKey = ''
      return
    }
    const queryKey = currentQueryKey()
    if (
      matchedRecipes.value.length > 0 &&
      !force &&
      lastMatchedInventoryVersion.value === inventoryStore.inventoryVersion &&
      lastMatchedQueryKey === queryKey
    ) return

    const requestVersion = ++matchRequestVersion
    const owner = authStore.user?.id
    isMatching.value = true
    try {
      const response = await matchRecipesApi(currentRecipeQuery())
      if (
        requestVersion !== matchRequestVersion ||
        queryKey !== currentQueryKey() ||
        owner !== authStore.user?.id
      ) return
      matchedRecipes.value = response.items
      for (const match of response.items) {
        if (match.recipe.is_favorite) favoriteIds.value.add(match.recipe.id)
      }
      lastMatchedInventoryVersion.value = inventoryStore.inventoryVersion
      lastMatchedQueryKey = queryKey
      syncFavoritesToLists()
    } catch {
      if (requestVersion === matchRequestVersion && owner === authStore.user?.id) {
        matchedRecipes.value = []
      }
    } finally {
      if (requestVersion === matchRequestVersion) isMatching.value = false
    }
  }

  async function loadAllRecipes(targetPage = 1, append = false) {
    const shouldAppend = append && targetPage > 1
    const requestVersion = ++allRequestVersion
    const queryKey = currentQueryKey()
    const owner = authStore.user?.id ?? null
    if (!shouldAppend) isLoading.value = true
    isAllRecipesLoading.value = true
    try {
      const response = await getRecipesApi(currentRecipeQuery({
        limit: pageSize,
        offset: (targetPage - 1) * pageSize
      }))
      if (
        requestVersion !== allRequestVersion ||
        queryKey !== currentQueryKey() ||
        owner !== (authStore.user?.id ?? null)
      ) return
      allRecipes.value = shouldAppend ? [...allRecipes.value, ...response.items] : response.items
      for (const recipe of response.items) {
        if (recipe.is_favorite) favoriteIds.value.add(recipe.id)
      }
      syncFavoritesToLists()
      totalCount.value = response.total
      page.value = targetPage
    } catch {
      if (requestVersion !== allRequestVersion || owner !== (authStore.user?.id ?? null)) return
      if (!navigator.onLine) {
        const cached = await getCachedPublicRecipes()
        if (requestVersion !== allRequestVersion || owner !== (authStore.user?.id ?? null)) return
        const filtered = cached
          .filter((recipe) => recipeSearchMatches(recipe, searchQuery.value) && filterMatched(recipe))
          .sort((left, right) => left.title.localeCompare(right.title, 'ru-RU'))
        const offset = (targetPage - 1) * pageSize
        const pageItems = filtered.slice(offset, offset + pageSize)
        allRecipes.value = shouldAppend ? [...allRecipes.value, ...pageItems] : pageItems
        totalCount.value = filtered.length
        page.value = targetPage
      } else if (!shouldAppend) {
        allRecipes.value = []
        totalCount.value = 0
      }
    } finally {
      if (requestVersion === allRequestVersion) {
        isLoading.value = false
        isAllRecipesLoading.value = false
      }
    }
  }

  async function loadFavorites(force = false) {
    if (!authStore.isAuthenticated) {
      favoriteCatalog.value = []
      favoriteResults.value = []
      favoriteIds.value.clear()
      return
    }
    if (favoriteCatalog.value.length > 0 && !force && !navigator.onLine) {
      await loadFavoriteResults()
      return
    }
    const requestVersion = ++favoritesRequestVersion
    const owner = authStore.user?.id
    isFavoritesLoading.value = true
    favoritesError.value = false
    try {
      const favorites = await getFavoriteRecipesApi()
      if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
      favoriteCatalog.value = favorites
      favoriteIds.value = new Set(favorites.map((recipe) => recipe.id))
      syncFavoritesToLists()
      if (owner) await cachePersonalRecipes(owner, favorites)
      if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
      await cachePublicRecipes(favorites)
      if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
      await cacheFavoriteRecipes(favorites)
      if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
      await loadFavoriteResults()
    } catch {
      if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
      if (!navigator.onLine && owner) {
        const [publicCached, personalCached] = await Promise.all([
          getCachedFavoriteRecipes(),
          getCachedPersonalRecipes(owner)
        ])
        if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
        favoriteCatalog.value = [
          ...publicCached,
          ...personalCached.filter((recipe) => recipe.is_favorite)
        ]
        favoriteIds.value = new Set(favoriteCatalog.value.map((recipe) => recipe.id))
        syncFavoritesToLists()
        await loadFavoriteResults()
      } else {
        favoritesError.value = true
        favoriteResults.value = []
      }
    } finally {
      if (requestVersion === favoritesRequestVersion) isFavoritesLoading.value = false
    }
  }

  async function loadFavoriteResults() {
    if (!authStore.isAuthenticated) {
      favoriteResults.value = []
      return
    }
    const requestVersion = ++favoritesRequestVersion
    const owner = authStore.user?.id
    const query = currentRecipeQuery()
    const queryKey = JSON.stringify(query)
    favoritesError.value = false
    isFavoritesLoading.value = true
    try {
      const results = await getFavoriteRecipesApi(query)
      if (requestVersion !== favoritesRequestVersion || queryKey !== currentQueryKey() || owner !== authStore.user?.id) return
      favoriteResults.value = results
      for (const recipe of results) favoriteIds.value.add(recipe.id)
      syncFavoritesToLists()
    } catch {
      if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
      if (!navigator.onLine) {
        const personalCached = owner ? await getCachedPersonalRecipes(owner) : []
        if (requestVersion !== favoritesRequestVersion || owner !== authStore.user?.id) return
        const favoritesById = new Map<number, RecipeResponse>()
        for (const recipe of favoriteCatalog.value) {
          if (recipe.is_favorite) favoritesById.set(recipe.id, recipe)
        }
        for (const recipe of personalCached) {
          if (recipe.is_favorite) favoritesById.set(recipe.id, recipe)
        }
        favoriteResults.value = [...favoritesById.values()]
          .filter((recipe) => recipeSearchMatches(recipe, searchQuery.value) && filterMatched(recipe))
      } else {
        favoritesError.value = true
        favoriteResults.value = []
      }
    } finally {
      if (requestVersion === favoritesRequestVersion) isFavoritesLoading.value = false
    }
  }

  async function loadMineRecipes(targetPage = 1, append = false) {
    if (!authStore.isAuthenticated) {
      myRecipes.value = []
      mineTotal.value = 0
      mineError.value = false
      return
    }
    const shouldAppend = append && targetPage > 1
    const requestVersion = ++mineRequestVersion
    const owner = authStore.user?.id
    const queryKey = currentQueryKey()
    if (!shouldAppend) isMineLoading.value = true
    mineError.value = false
    try {
      const response = await getMyRecipesApi(currentRecipeQuery({
        limit: pageSize,
        offset: (targetPage - 1) * pageSize
      }))
      if (
        requestVersion !== mineRequestVersion ||
        owner !== authStore.user?.id ||
        queryKey !== currentQueryKey()
      ) return
      myRecipes.value = shouldAppend ? [...myRecipes.value, ...response.items] : response.items
      mineTotal.value = response.total
      minePage.value = targetPage
      for (const recipe of response.items) {
        if (recipe.is_favorite) favoriteIds.value.add(recipe.id)
      }
      syncFavoritesToLists()
    } catch {
      if (requestVersion !== mineRequestVersion || owner !== authStore.user?.id) return
      if (!navigator.onLine && owner) {
        const cached = await getCachedPersonalRecipes(owner)
        if (requestVersion !== mineRequestVersion || owner !== authStore.user?.id) return
        const filtered = cached
          .filter((recipe) => recipeSearchMatches(recipe, searchQuery.value) && filterMatched(recipe))
          .sort((left, right) => right.created_at.localeCompare(left.created_at))
        const offset = (targetPage - 1) * pageSize
        const pageItems = filtered.slice(offset, offset + pageSize)
        myRecipes.value = shouldAppend ? [...myRecipes.value, ...pageItems] : pageItems
        mineTotal.value = filtered.length
        minePage.value = targetPage
      } else {
        mineError.value = true
        if (!shouldAppend) {
          myRecipes.value = []
          mineTotal.value = 0
        }
      }
    } finally {
      if (requestVersion === mineRequestVersion) isMineLoading.value = false
    }
  }


  async function setPage(value: number) {
    const next = Math.min(totalPages.value, Math.max(1, value))
    if (next !== page.value) {
      await loadAllRecipes(next)
    }
  }

  async function loadRecipeById(id: number): Promise<RecipeResponse | null> {
    const requestVersion = ++detailRequestVersion
    const owner = authStore.user?.id
    isDetailLoading.value = true
    if (!navigator.onLine) {
      const cached = owner
        ? (await getCachedPersonalRecipe(owner, id)) ?? (await getCachedPublicRecipe(id))
        : await getCachedPublicRecipe(id)
      if (requestVersion === detailRequestVersion && owner === authStore.user?.id) {
        currentRecipe.value = cached ?? null
      }
      if (requestVersion === detailRequestVersion) isDetailLoading.value = false
      return currentRecipe.value
    }

    try {
      const recipe = await getRecipeByIdApi(id)
      if (requestVersion !== detailRequestVersion || owner !== authStore.user?.id) return null
      currentRecipe.value = recipe
      if (recipe.is_personal && owner) {
        await cachePersonalRecipe(owner, recipe)
      } else if (!recipe.is_personal) {
        await cachePublicRecipe(recipe)
      }
      await cacheFavoriteRecipe(recipe)
      return currentRecipe.value
    } catch {
      if (requestVersion === detailRequestVersion && owner === authStore.user?.id) {
        currentRecipe.value = null
      }
      return null
    } finally {
      if (requestVersion === detailRequestVersion) isDetailLoading.value = false
    }
  }

  async function toggleFavorite(recipeId: number) {
    let target = [...allRecipes.value, ...myRecipes.value, ...favoriteResults.value]
      .find((recipe) => recipe.id === recipeId)
    if (!target) {
      target = matchedRecipes.value.find((match) => match.recipe.id === recipeId)?.recipe
    }
    if (!target && currentRecipe.value?.id === recipeId) target = currentRecipe.value
    if (!target) return

    const owner = authStore.user?.id
    const previousState = target.is_favorite
    const nextState = !previousState
    updateFavoriteState(recipeId, nextState)
    try {
      if (nextState) {
        await addFavoriteApi(recipeId)
      } else {
        await removeFavoriteApi(recipeId)
      }
    } catch {
      if (owner === authStore.user?.id) updateFavoriteState(recipeId, previousState)
      return
    }
    if (owner !== authStore.user?.id) return

    let fullRecipe = currentRecipe.value?.id === recipeId ? currentRecipe.value : target
    if (!fullRecipe.ingredients) {
      try {
        fullRecipe = await getRecipeByIdApi(recipeId)
      } catch {
        fullRecipe = target
      }
    }
    fullRecipe.is_favorite = nextState
    try {
      if (fullRecipe.is_personal && owner) {
        await cachePersonalRecipe(owner, fullRecipe)
      } else if (nextState) {
        await cacheFavoriteRecipe(fullRecipe)
      } else {
        await removeCachedFavoriteRecipe(recipeId)
      }
    } catch {
      // The server mutation succeeded; a local cache failure must not roll it back.
    }
  }

  function updateFavoriteState(recipeId: number, isFav: boolean) {
    if (isFav) favoriteIds.value.add(recipeId)
    else favoriteIds.value.delete(recipeId)
    syncFavoritesToLists()
    const source = [
      ...allRecipes.value,
      ...myRecipes.value,
      ...favoriteResults.value,
      ...matchedRecipes.value.map((match) => match.recipe),
      ...(currentRecipe.value ? [currentRecipe.value] : [])
    ].find((recipe) => recipe.id === recipeId)
    if (isFav && source && !favoriteCatalog.value.some((recipe) => recipe.id === recipeId)) {
      favoriteCatalog.value.unshift(source)
    }
    if (
      isFav &&
      source &&
      recipeSearchMatches(source, searchQuery.value) &&
      filterMatched(source) &&
      !favoriteResults.value.some((recipe) => recipe.id === recipeId)
    ) {
      favoriteResults.value.unshift(source)
    }
    if (!isFav) {
      favoriteCatalog.value = favoriteCatalog.value.filter((recipe) => recipe.id !== recipeId)
      favoriteResults.value = favoriteResults.value.filter((recipe) => recipe.id !== recipeId)
      void removeCachedFavoriteRecipe(recipeId)
    }
  }


  async function personalRecipeCreated(recipe: RecipeResponse): Promise<void> {
    const owner = authStore.user?.id
    if (!owner || !recipe.is_personal) return
    await cachePersonalRecipe(owner, recipe)
    if (owner !== authStore.user?.id) return
    if (recipeSearchMatches(recipe, searchQuery.value) && filterMatched(recipe)) {
      const alreadyListed = myRecipes.value.some((item) => item.id === recipe.id)
      if (!alreadyListed) {
        myRecipes.value = [recipe, ...myRecipes.value]
        mineTotal.value += 1
      }
    }
    matchedRecipes.value = []
    lastMatchedInventoryVersion.value = -1
    lastMatchedQueryKey = ''
    await loadMatchedRecipes(true)
  }

  async function addMissingToShopping(
    recipeId: number,
    servings: number = 2,
    request?: AddFromRecipeRequest
  ) {
    return await addMissingIngredientsToShoppingListApi(recipeId, servings, request)
  }

  const cookSubstitutions = ref<{
    ownerId: string | null
    recipeId: number
    selections: Record<number, number>
  } | null>(null)
  watch(
    () => authStore.user?.id ?? null,
    () => {
      resetCookSession()
      matchedRecipes.value = []
      lastMatchedInventoryVersion.value = -1
      lastMatchedQueryKey = ''
      allRecipes.value = []
      totalCount.value = 0
      page.value = 1
      favoriteCatalog.value = []
      favoriteResults.value = []
      favoriteIds.value = new Set()
      myRecipes.value = []
      mineTotal.value = 0
      minePage.value = 1
      currentRecipe.value = null
      matchRequestVersion++
      allRequestVersion++
      favoritesRequestVersion++
      mineRequestVersion++
      detailRequestVersion++
      isMatching.value = false
      isAllRecipesLoading.value = false
      isFavoritesLoading.value = false
      isMineLoading.value = false
    }
  )

  function beginCookSession(recipeId: number) {
    cookSubstitutions.value = {
      ownerId: authStore.user?.id ?? null,
      recipeId,
      selections: {}
    }
  }

  function resetCookSession() {
    cookSubstitutions.value = null
  }

  function currentCookSession(recipeId: number) {
    const session = cookSubstitutions.value
    if (
      !session ||
      session.recipeId !== recipeId ||
      session.ownerId !== (authStore.user?.id ?? null)
    ) {
      cookSubstitutions.value = null
      return null
    }
    return session
  }

  function possibleInventoryCandidates() {
    const excludedIds = new Set(authStore.user?.excludedIngredientIds ?? [])
    return inventoryStore.items.flatMap((item) => {
      if (item.id == null) return []
      return [{
        id: item.id,
        name: item.name,
        inStock: item.inStock !== false,
        excluded: item.ingredientId != null && excludedIds.has(item.ingredientId)
      }]
    })
  }

  function possibleCookCandidate(recipeName: string) {
    return findPossibleIngredientCandidate(recipeName, possibleInventoryCandidates())
  }

  function selectedCookCandidate(recipeId: number, recipeIngredientId: number) {
    const session = currentCookSession(recipeId)
    const inventoryItemId = session?.selections[recipeIngredientId]
    if (!session || inventoryItemId == null) return null

    const ingredient = currentRecipe.value?.ingredients?.find((item) => item.id === recipeIngredientId)
    const inventoryItem = inventoryStore.items.find((item) => item.id === inventoryItemId)
    const bestCandidate = ingredient
      ? findPossibleIngredientCandidate(ingredient.name, possibleInventoryCandidates())
      : null
    if (!inventoryItem || inventoryItem.inStock === false || bestCandidate?.id !== inventoryItemId) {
      delete session.selections[recipeIngredientId]
      return null
    }
    return inventoryItem
  }

  function selectCookCandidate(recipeId: number, recipeIngredientId: number, inventoryItemId: number) {
    const session = currentCookSession(recipeId)
    const ingredient = currentRecipe.value?.ingredients?.find((item) => item.id === recipeIngredientId)
    if (!session || !ingredient) return false

    const candidate = findPossibleIngredientCandidate(ingredient.name, possibleInventoryCandidates())
    if (candidate?.id !== inventoryItemId) return false
    session.selections[recipeIngredientId] = inventoryItemId
    return true
  }

  function clearCookCandidate(recipeId: number, recipeIngredientId: number) {
    const session = currentCookSession(recipeId)
    if (session) delete session.selections[recipeIngredientId]
  }

  function getCookSelections(recipeId: number) {
    const session = currentCookSession(recipeId)
    if (!session) return []
    return Object.entries(session.selections).map(([recipeIngredientId, inventoryItemId]) => ({
      recipeIngredientId: Number(recipeIngredientId),
      inventoryItemId
    }))
  }

  return {
    matchedRecipes,
    allRecipes,
    favoriteCatalog,
    myRecipes,
    mineTotal,
    minePage,
    totalCount,
    page,
    pageSize,
    totalPages,
    currentRecipe,
    isLoading,
    isAllRecipesLoading,
    hasMoreRecipes,
    isFavoritesLoading,
    favoritesError,
    isMineLoading,
    mineError,
    hasMoreMineRecipes,
    isMatching,
    isDetailLoading,
    activeTab,
    searchQuery,
    timeFilter,
    difficultyFilter,
    saveExpiringOnly,
    expiringItems,
    filteredMatchedRecipes,
    filteredAllRecipes,
    visibleAllRecipes,
    favoriteRecipes,
    getSavingIngredients,
    loadMatchedRecipes,
    loadAllRecipes,
    loadFavorites,
    loadFavoriteResults,
    loadMineRecipes,
    setPage,
    loadRecipeById,
    toggleFavorite,
    personalRecipeCreated,
    addMissingToShopping,
    beginCookSession,
    resetCookSession,
    selectedCookCandidate,
    possibleCookCandidate,
    selectCookCandidate,
    clearCookCandidate,
    getCookSelections
  }
})
