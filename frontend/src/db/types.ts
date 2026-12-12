import type { RecipeResponse } from '@/types/recipe'

export type QuantityLevel = 'few' | 'medium' | 'much'

export interface LocalInventoryItem {
  id?: number
  serverId?: string | null
  ingredientId?: number | null
  name: string
  category: string
  amount?: number | null
  unit?: string | null
  approximateQuantity?: QuantityLevel | null
  expirationDate?: string | null
  inStock?: boolean
  synced: number
  updatedAt: string
}

export interface LocalShoppingItem {
  id?: number
  serverId?: string | null
  ingredientId?: number | null
  name: string
  category: string
  amount?: number | null
  unit?: string | null
  approximateQuantity?: QuantityLevel | null
  isBought: boolean
  synced: number
  updatedAt: string
}

export interface CachedFavoriteRecipe {
  id: number
  recipe: import('@/types/recipe').RecipeResponse
  updatedAt: string
}

export interface PendingCookingEvent {
  ownerId: string
  clientId: string
  recipeId: number
  completedAt: string
}

export interface CachedRecipe {
  id: number
  recipe: RecipeResponse
  updatedAt: string
}

export interface CachedPersonalRecipe {
  ownerId: string
  id: number
  recipe: RecipeResponse
  updatedAt: string
}
