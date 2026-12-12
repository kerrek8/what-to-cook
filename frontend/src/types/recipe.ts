export type RecipeDifficulty = 'легко' | 'средне' | 'сложно'
export type IngredientCriticality = 'основной' | 'важный' | 'опциональный'

export interface RecipeIngredientResponse {
  id: number
  ingredient_id: number
  name: string
  category: string
  amount?: number | null
  unit?: string | null
  display_text?: string | null
  criticality: IngredientCriticality | string
  is_pantry_essential: boolean
}

export interface RecipeResponse {
  id: number
  external_id?: string | null
  title: string
  description?: string | null
  instructions: string[]
  cooking_time_minutes: number
  difficulty: RecipeDifficulty | string
  image_url?: string | null
  is_favorite: boolean
  is_personal: boolean
  ingredients?: RecipeIngredientResponse[]
  created_at: string
  updated_at: string
}

export interface RecipeListResponse {
  items: RecipeResponse[]
  total: number
}

export interface RecipeQuery {
  q?: string
  difficulty?: string
  max_time?: number
  min_time?: number
  limit?: number
  offset?: number
}

export interface RecipeMatchItem {
  recipe: RecipeResponse
  match_percentage: number
  total_ingredients: number
  available_count: number
  possible_count: number
  used_ingredients: RecipeIngredientResponse[]
  missing_ingredients: RecipeIngredientResponse[]
  can_cook_now: boolean
}

export interface RecipeMatchResponse {
  items: RecipeMatchItem[]
  total: number
}

export interface AddFromRecipeResponse {
  recipe_id: number
  added_count: number
  items: Array<{
    id: string
    ingredient_id?: number | null
    name: string
    category: string
    amount?: number | null
    unit?: string | null
    is_bought: boolean
  }>
}

export interface ConfirmedRecipeCandidate {
  recipe_ingredient_id: number
  inventory_item_id: string
}

export interface AddFromRecipeRequest {
  confirmed?: ConfirmedRecipeCandidate[]
}
