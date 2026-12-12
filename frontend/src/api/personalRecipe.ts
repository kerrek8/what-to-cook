import { apiClient } from './client'
import type { RecipeResponse } from '@/types/recipe'

export interface PersonalRecipeIngredientInput {
  name: string
  ingredient_id?: number
  amount?: number
  unit?: string
  display_text?: string
  criticality: 'основной' | 'важный' | 'опциональный'
}

export interface PersonalRecipeInput {
  title: string
  description?: string
  difficulty: 'легко' | 'средне' | 'сложно'
  cooking_time_minutes: number
  ingredients: PersonalRecipeIngredientInput[]
  instructions: string[]
}

export async function createPersonalRecipeApi(
  recipe: PersonalRecipeInput,
  photo?: File
): Promise<RecipeResponse> {
  const formData = new FormData()
  formData.append('recipe', JSON.stringify(recipe))
  if (photo) formData.append('photo', photo)

  const { data } = await apiClient.post<RecipeResponse>('/api/v1/recipes', formData)
  return data
}
