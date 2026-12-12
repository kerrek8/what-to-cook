import { defineStore } from 'pinia'
import { isAxiosError } from 'axios'
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  createCookingEventApi,
  getCookingHistoryApi,
  getCookingSummaryApi
} from '@/api/cooking'
import type { CookingEventPayload, CookingHistoryItem } from '@/api/cooking'
import {
  enqueueCookingEvent,
  getPendingCookingEvents,
  removePendingCookingEvent
} from '@/db'

interface RejectedCookingEvent {
  clientId: string
  message: string
}

function isPermanentCookingError(error: unknown): boolean {
  return isAxiosError(error) && [400, 404, 409].includes(error.response?.status ?? 0)
}

function rejectionMessage(error: unknown): string {
  if (!isAxiosError(error)) return 'Событие отклонено сервером.'
  if (error.response?.status === 404) return 'Рецепт недоступен, поэтому готовку нельзя добавить в историю.'
  if (error.response?.status === 409) return 'Идентификатор этой готовки уже использован с другими данными.'
  return 'Сервер отклонил данные о готовке.'
}

export const useCookingJournalStore = defineStore('cookingJournal', () => {
  const auth = useAuthStore()
  const history = ref<CookingHistoryItem[]>([])
  const nextCursor = ref<string | null>(null)
  const isLoadingHistory = ref(false)
  const isLoadingMore = ref(false)
  const historyError = ref(false)
  const pendingCount = ref(0)
  const syncError = ref(false)
  const rejectedEvents = ref<RejectedCookingEvent[]>([])
  const summaryCount = ref<number | null>(null)
  const mostUsedIngredient = ref<string | null>(null)
  const summaryError = ref(false)
  const ownerId = computed(() => auth.isAuthenticated ? auth.user?.id ?? null : null)
  const ownerProcesses = new Map<string, Promise<void>>()
  const rejectedByOwner = new Map<string, Set<string>>()
  let loadVersion = 0

  async function sendPending(owner: string): Promise<void> {
    const running = ownerProcesses.get(owner)
    if (running) return running
    const process = (async () => {
      if (ownerId.value === owner) syncError.value = false
      try {
        const events = await getPendingCookingEvents(owner)
        if (ownerId.value !== owner) return
        const rejected = rejectedByOwner.get(owner) ?? new Set<string>()
        pendingCount.value = events.length
        for (const event of events) {
          if (ownerId.value !== owner) return
          if (rejected.has(event.clientId)) continue
          try {
            await createCookingEventApi({
              client_id: event.clientId,
              recipe_id: event.recipeId,
              completed_at: event.completedAt
            })
            await removePendingCookingEvent(owner, event.clientId)
            if (ownerId.value !== owner) return
            pendingCount.value = Math.max(0, pendingCount.value - 1)
          } catch (error: unknown) {
            if (ownerId.value !== owner) return
            if (isAxiosError(error) && error.response?.status === 401) return
            if (isPermanentCookingError(error)) {
              rejected.add(event.clientId)
              rejectedByOwner.set(owner, rejected)
              rejectedEvents.value = events
                .filter((entry) => rejected.has(entry.clientId))
                .map((entry) => ({ clientId: entry.clientId, message: rejectionMessage(error) }))
              continue
            }
            syncError.value = true
            return
          }
        }
      } catch {
        if (ownerId.value === owner) syncError.value = true
      }
    })().finally(() => ownerProcesses.delete(owner))
    ownerProcesses.set(owner, process)
    return process
  }

  async function refreshPending(): Promise<void> {
    const owner = ownerId.value
    if (!owner) {
      pendingCount.value = 0
      return
    }
    await sendPending(owner)
  }

  async function recordCooking(payload: CookingEventPayload): Promise<void> {
    const owner = ownerId.value
    if (!owner) return
    try {
      await enqueueCookingEvent({
        ownerId: owner,
        clientId: payload.client_id,
        recipeId: payload.recipe_id,
        completedAt: payload.completed_at
      })
      if (ownerId.value !== owner) return
    } catch (storageError) {
      if (ownerId.value !== owner) return
      try {
        await createCookingEventApi(payload)
      } catch (networkError) {
        throw new AggregateError([storageError, networkError], 'Не удалось сохранить готовку локально или отправить на сервер.')
      }
      return
    }
    if (ownerId.value !== owner) return
    pendingCount.value += 1
    await sendPending(owner)
  }

  async function removeRejectedEvent(clientId: string): Promise<void> {
    const owner = ownerId.value
    if (!owner) return
    await removePendingCookingEvent(owner, clientId)
    if (ownerId.value !== owner) return
    rejectedByOwner.get(owner)?.delete(clientId)
    rejectedEvents.value = rejectedEvents.value.filter((event) => event.clientId !== clientId)
    pendingCount.value = Math.max(0, pendingCount.value - 1)
  }

  async function loadSummary(): Promise<void> {
    const owner = ownerId.value
    if (!owner) {
      summaryCount.value = null
      mostUsedIngredient.value = null
      return
    }
    summaryError.value = false
    try {
      const summary = await getCookingSummaryApi()
      if (ownerId.value !== owner) return
      summaryCount.value = summary.cooked_count
      mostUsedIngredient.value = summary.most_used_ingredient
    } catch {
      if (ownerId.value === owner) summaryError.value = true
    }
  }

  async function loadHistory(reset = true): Promise<void> {
    const owner = ownerId.value
    if (!owner) {
      history.value = []
      nextCursor.value = null
      historyError.value = false
      return
    }
    if (reset) {
      const version = ++loadVersion
      isLoadingHistory.value = true
      historyError.value = false
      try {
        const page = await getCookingHistoryApi(20)
        if (ownerId.value !== owner || version !== loadVersion) return
        history.value = page.items
        nextCursor.value = page.next_cursor
      } catch {
        if (ownerId.value === owner && version === loadVersion) historyError.value = true
      } finally {
        if (version === loadVersion) isLoadingHistory.value = false
      }
      return
    }

    const cursor = nextCursor.value
    if (!cursor || isLoadingMore.value) return
    isLoadingMore.value = true
    historyError.value = false
    try {
      const page = await getCookingHistoryApi(20, cursor)
      if (ownerId.value !== owner || nextCursor.value !== cursor) return
      history.value = [...history.value, ...page.items]
      nextCursor.value = page.next_cursor
    } catch {
      if (ownerId.value === owner) historyError.value = true
    } finally {
      isLoadingMore.value = false
    }
  }

  watch(ownerId, (current) => {
    loadVersion++
    history.value = []
    isLoadingHistory.value = false
    isLoadingMore.value = false
    nextCursor.value = null
    historyError.value = false
    summaryCount.value = null
    mostUsedIngredient.value = null
    summaryError.value = false
    pendingCount.value = 0
    syncError.value = false
    rejectedByOwner.clear()
    rejectedEvents.value = []
    if (current) void sendPending(current)
  }, { immediate: true })

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => void refreshPending())
  }

  return {
    history,
    nextCursor,
    isLoadingHistory,
    isLoadingMore,
    historyError,
    pendingCount,
    syncError,
    rejectedEvents,
    summaryCount,
    mostUsedIngredient,
    summaryError,
    hasMore: computed(() => Boolean(nextCursor.value)),
    recordCooking,
    refreshPending,
    removeRejectedEvent,
    loadSummary,
    loadHistory
  }
})
