import Dexie, { type EntityTable, type Table } from 'dexie'
import type {
  CachedFavoriteRecipe,
  CachedPersonalRecipe,
  CachedRecipe,
  LocalInventoryItem,
  LocalShoppingItem,
  PendingCookingEvent
} from './types'
import type { RecipeResponse } from '@/types/recipe'
import type { InventoryItemResponse } from '@/types/inventory'
import type { ShoppingItemResponse } from '@/types/shopping'

export class WhatCookDatabase extends Dexie {
  inventory!: EntityTable<LocalInventoryItem, 'id'>
  shoppingList!: EntityTable<LocalShoppingItem, 'id'>
  favoriteRecipes!: EntityTable<CachedFavoriteRecipe, 'id'>
  pendingCookingEvents!: Table<PendingCookingEvent, [string, string]>
  publicRecipes!: EntityTable<CachedRecipe, 'id'>
  personalRecipes!: Table<CachedPersonalRecipe, [string, number]>

  constructor() {
    super('WhatCookDB')
    this.version(1).stores({
      inventory: '++id, serverId, ingredientId, name, category, expirationDate, synced',
      shoppingList: '++id, serverId, ingredientId, name, category, isBought, synced'
    })
    this.version(2).stores({
      inventory: '++id, serverId, ingredientId, name, category, expirationDate, synced',
      shoppingList: '++id, serverId, ingredientId, name, category, isBought, synced',
      favoriteRecipes: 'id, updatedAt'
    })
    this.version(3).stores({
      inventory: '++id, serverId, ingredientId, name, category, expirationDate, synced',
      shoppingList: '++id, serverId, ingredientId, name, category, isBought, synced',
      favoriteRecipes: 'id, updatedAt',
      pendingCookingEvents: '[ownerId+clientId], ownerId'
    })
    this.version(4).stores({
      inventory: '++id, serverId, ingredientId, name, category, expirationDate, synced',
      shoppingList: '++id, serverId, ingredientId, name, category, isBought, synced',
      favoriteRecipes: 'id, updatedAt',
      pendingCookingEvents: '[ownerId+clientId], ownerId',
      publicRecipes: 'id, updatedAt',
      personalRecipes: '[ownerId+id], ownerId, id, updatedAt'
    })
  }
}

export const db = new WhatCookDatabase()

export async function getCachedFavoriteRecipes(): Promise<RecipeResponse[]> {
  const entries = await db.favoriteRecipes.toArray()
  return entries.map(entry => entry.recipe)
}

export async function cacheFavoriteRecipes(recipes: RecipeResponse[]): Promise<void> {
  const now = new Date().toISOString()
  const publicFavorites = JSON.parse(JSON.stringify(recipes.filter((recipe) => recipe.is_favorite && !recipe.is_personal)))
  await db.transaction('rw', db.favoriteRecipes, async () => {
    await db.favoriteRecipes.clear()
    await db.favoriteRecipes.bulkPut(publicFavorites.map((recipe: RecipeResponse) => ({
      id: recipe.id,
      recipe,
      updatedAt: now
    })))
  })
}

export async function cacheFavoriteRecipe(recipe: RecipeResponse): Promise<void> {
  if (!recipe.is_favorite || recipe.is_personal) return
  const plain = JSON.parse(JSON.stringify(recipe))
  await db.favoriteRecipes.put({ id: recipe.id, recipe: plain, updatedAt: new Date().toISOString() })
}

export async function cachePublicRecipe(recipe: RecipeResponse): Promise<void> {
  if (recipe.is_personal) return
  const plain = JSON.parse(JSON.stringify(recipe))
  await db.publicRecipes.put({ id: recipe.id, recipe: plain, updatedAt: new Date().toISOString() })
}

export async function cachePublicRecipes(recipes: RecipeResponse[]): Promise<void> {
  const now = new Date().toISOString()
  const publicRecipes = JSON.parse(JSON.stringify(recipes.filter((recipe) => !recipe.is_personal)))
  if (publicRecipes.length === 0) return
  await db.publicRecipes.bulkPut(publicRecipes.map((recipe: RecipeResponse) => ({
    id: recipe.id,
    recipe,
    updatedAt: now
  })))
}

export async function getCachedPublicRecipe(id: number): Promise<RecipeResponse | undefined> {
  return (await db.publicRecipes.get(id))?.recipe
}

export async function getCachedPublicRecipes(): Promise<RecipeResponse[]> {
  const entries = await db.publicRecipes.toArray()
  return entries.map((entry) => entry.recipe)
}

export async function cachePersonalRecipe(ownerId: string, recipe: RecipeResponse): Promise<void> {
  if (!recipe.is_personal) return
  const plain = JSON.parse(JSON.stringify(recipe))
  await db.personalRecipes.put({ ownerId, id: recipe.id, recipe: plain, updatedAt: new Date().toISOString() })
}

export async function getCachedPersonalRecipe(ownerId: string, id: number): Promise<RecipeResponse | undefined> {
  return (await db.personalRecipes.get([ownerId, id]))?.recipe
}

export async function getCachedPersonalRecipes(ownerId: string): Promise<RecipeResponse[]> {
  const entries = await db.personalRecipes.where('ownerId').equals(ownerId).toArray()
  return entries.map((entry) => entry.recipe)
}

export async function removeCachedFavoriteRecipe(id: number): Promise<void> {
  await db.favoriteRecipes.delete(id)
}

export async function clearAllLocalData(): Promise<void> {
  await Promise.all([
    db.inventory.clear(),
    db.shoppingList.clear(),
    db.favoriteRecipes.clear(),
    db.personalRecipes.clear()
  ])
}

export async function enqueueCookingEvent(event: PendingCookingEvent): Promise<void> {
  await db.pendingCookingEvents.put(event)
}

export async function getPendingCookingEvents(ownerId: string): Promise<PendingCookingEvent[]> {
  return db.pendingCookingEvents.where('ownerId').equals(ownerId).toArray()
}

export async function removePendingCookingEvent(ownerId: string, clientId: string): Promise<void> {
  await db.pendingCookingEvents.delete([ownerId, clientId])
}

export async function getCachedRecipe(id: number, ownerId?: string): Promise<RecipeResponse | undefined> {
  if (ownerId) {
    const personal = await getCachedPersonalRecipe(ownerId, id)
    if (personal) return personal
  }
  return getCachedPublicRecipe(id)
}

export async function cachePersonalRecipes(ownerId: string, recipes: RecipeResponse[]): Promise<void> {
  const personal = recipes.filter((recipe) => recipe.is_personal)
  await db.personalRecipes.bulkPut(personal.map((recipe) => ({
    ownerId,
    id: recipe.id,
    recipe: JSON.parse(JSON.stringify(recipe)) as RecipeResponse,
    updatedAt: new Date().toISOString()
  })))
}


export async function getCachedFavoriteRecipe(id: number): Promise<RecipeResponse | undefined> {
  return (await db.favoriteRecipes.get(id))?.recipe
}

export async function getLocalInventory(): Promise<LocalInventoryItem[]> {
  return await db.inventory.toArray()
}

export async function addLocalInventoryItem(
  item: Omit<LocalInventoryItem, 'id'>
): Promise<number> {
  return (await db.inventory.add({
    ...item,
    updatedAt: new Date().toISOString()
  })) as number
}

export async function updateLocalInventoryItem(
  id: number,
  changes: Partial<LocalInventoryItem>
): Promise<number> {
  return await db.inventory.update(id, {
    ...changes,
    updatedAt: new Date().toISOString()
  })
}

export async function deleteLocalInventoryItem(id: number): Promise<void> {
  await db.inventory.delete(id)
}

export async function syncServerInventory(
  serverItems: InventoryItemResponse[]
): Promise<LocalInventoryItem[]> {
  const localItems = await db.inventory.toArray()
  const serverMap = new Map(serverItems.map((s) => [s.id, s]))

  for (const local of localItems) {
    if (local.serverId) {
      if (serverMap.has(local.serverId)) {
        const s = serverMap.get(local.serverId)!
        await db.inventory.update(local.id!, {
          name: s.name,
          category: s.category,
          amount: s.amount,
          unit: s.unit,
          approximateQuantity: s.approximate_quantity,
          inStock: s.in_stock,
          expirationDate: s.expiration_date,
          synced: 1,
          updatedAt: s.updated_at
        })
        serverMap.delete(local.serverId)
      } else if (local.synced === 1) {
        await db.inventory.delete(local.id!)
      }
    }
  }

  for (const s of serverMap.values()) {
    await db.inventory.add({
      serverId: s.id,
      ingredientId: s.ingredient_id,
      name: s.name,
      category: s.category,
      amount: s.amount,
      unit: s.unit,
      approximateQuantity: s.approximate_quantity,
      inStock: s.in_stock,
      expirationDate: s.expiration_date,
      synced: 1,
      updatedAt: s.updated_at
    })
  }

  return await db.inventory.toArray()
}

export async function getLocalShoppingList(): Promise<LocalShoppingItem[]> {
  return await db.shoppingList.toArray()
}

export async function addLocalShoppingItem(
  item: Omit<LocalShoppingItem, 'id'>
): Promise<number> {
  return (await db.shoppingList.add({
    ...item,
    updatedAt: new Date().toISOString()
  })) as number
}

export async function updateLocalShoppingItem(
  id: number,
  changes: Partial<LocalShoppingItem>
): Promise<number> {
  return await db.shoppingList.update(id, {
    ...changes,
    updatedAt: new Date().toISOString()
  })
}

export async function toggleLocalShoppingItem(id: number): Promise<boolean> {
  const item = await db.shoppingList.get(id)
  if (!item) return false
  const isBought = !item.isBought
  await db.shoppingList.update(id, {
    isBought,
    synced: 0,
    updatedAt: new Date().toISOString()
  })
  return isBought
}

export async function deleteLocalShoppingItem(id: number): Promise<void> {
  await db.shoppingList.delete(id)
}

export async function clearBoughtShoppingItems(): Promise<void> {
  await db.shoppingList.filter((item) => item.isBought).delete()
}

export async function syncServerShoppingList(
  serverItems: ShoppingItemResponse[]
): Promise<LocalShoppingItem[]> {
  const localItems = await db.shoppingList.toArray()
  const serverMap = new Map(serverItems.map((s) => [s.id, s]))

  for (const local of localItems) {
    if (local.serverId) {
      if (serverMap.has(local.serverId)) {
        const s = serverMap.get(local.serverId)!
        const keepLocal = local.synced === 0
        await db.shoppingList.update(local.id!, {
          name: s.name,
          category: s.category,
          amount: keepLocal && local.amount !== undefined ? local.amount : s.amount,
          unit: s.unit,
          isBought: keepLocal ? local.isBought : s.is_bought,
          synced: keepLocal ? 0 : 1,
          updatedAt: s.updated_at
        })
        serverMap.delete(local.serverId)
      } else if (local.synced === 1) {
        await db.shoppingList.delete(local.id!)
      }
    }
  }

  for (const s of serverMap.values()) {
    await db.shoppingList.add({
      serverId: s.id,
      ingredientId: s.ingredient_id,
      name: s.name,
      category: s.category,
      amount: s.amount,
      unit: s.unit,
      isBought: s.is_bought,
      synced: 1,
      updatedAt: s.updated_at
    })
  }

  return await db.shoppingList.toArray()
}
