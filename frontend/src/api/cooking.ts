import { apiClient } from './client'

export interface CookingEventPayload {
  client_id: string
  recipe_id: number
  completed_at: string
}

export interface CookingEventReceipt {
  id: string
}

export interface CookingHistoryItem {
  id: string
  recipe_id: number | null
  title: string
  completed_at: string
}

export interface CookingHistoryPage {
  items: CookingHistoryItem[]
  next_cursor: string | null
}

export interface CookingSummary {
  cooked_count: number
  most_used_ingredient: string | null
}

export async function createCookingEventApi(payload: CookingEventPayload): Promise<CookingEventReceipt> {
  const { data } = await apiClient.post<CookingEventReceipt>('/api/v1/cooking-events', payload)
  return data
}

export async function getCookingHistoryApi(limit = 20, cursor?: string): Promise<CookingHistoryPage> {
  const { data } = await apiClient.get<CookingHistoryPage>('/api/v1/cooking-events', {
    params: { limit, ...(cursor ? { cursor } : {}) }
  })
  return data
}

export async function getCookingSummaryApi(): Promise<CookingSummary> {
  const { data } = await apiClient.get<CookingSummary>('/api/v1/cooking-events/summary')
  return data
}
