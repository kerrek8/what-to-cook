import { defineStore } from 'pinia'
import { isAxiosError } from 'axios'
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { createCookingEventApi, getCookingHistoryApi } from '@/api/cooking'
import type { CookingEventPayload, CookingHistoryItem } from '@/api/cooking'
import {
  enqueueCookingEvent,
  getPendingCookingEvents,
  removePendingCookingEvent,
  removeOwnerCookingData
} from '@/db'

export const useCookingJournalStore = defineStore('cookingJournal', () => {
  const auth = useAuthStore()
  const history = ref<CookingHistoryItem[]>([])
  const nextCursor = ref<string | null>(null)
  const isLoadingHistory = ref(false)
  const isLoadingMore = ref(false)
  const historyError = ref(false)
  const pendingCount = ref(0)
  const syncError = ref(false)
  const summaryCount = ref<number | null>(null)
  const ownerId = computed(() => auth.isAuthenticated ? auth.user?.id ?? null : null)
  const ownerProcesses = new Map<string, Promise<void>>()
  let loadVersion = 0

  async function sendPending(owner: string): Promise<void> {
    const running = ownerProcesses.get(owner)
    if (running) return running
    const process = (async () => {
      syncError.value = false
      try {
        const events = await getPendingCookingEvents(owner)
        pendingCount.value = events.length
        for (const event of events) {
          if (ownerId.value !== owner) return
          try {
            await createCookingEventApi({
              client_id: event.clientId,
              recipe_id: event.recipeId,
              completed_at: event.completedAt
            })
            await removePendingCookingEvent(owner, event.clientId)
            pendingCount.value = Math.max(0, pendingCount.value - 1)
          } catch (error: unknown) {
            if (ownerId.value !== owner) return
            if (isAxiosError(error) && error.response?.status === 401) return
            syncError.value = true
            // Keep the event for a later retry; never report it as persisted.
            return
          }
        }
      } catch {
        syncError.value = true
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
    await enqueueCookingEvent({
      ownerId: owner,
      clientId: payload.client_id,
      recipeId: payload.recipe_id,
      completedAt: payload.completed_at
    })
    pendingCount.value += 1
    await sendPending(owner)
  }

  async function loadHistory(reset = true): Promise<void> {
    const owner = ownerId.value
    if (!owner) {
      history.value = []
      nextCursor.value = null
      historyError.value = false
      summaryCount.value = null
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
        // The API contract is paginated, with no total; do not infer a total from one page.
        summaryCount.value = null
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

  watch(ownerId, async (current, previous) => {
    loadVersion++
    history.value = []
    isLoadingHistory.value = false
    isLoadingMore.value = false
    nextCursor.value = null
    historyError.value = false
    summaryCount.value = null
    pendingCount.value = 0
    syncError.value = false
    if (previous) {
      try {
        await removeOwnerCookingData(previous)
      } catch {
        // Private local data must never be shown for the next account.
      }
    }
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
    summaryCount,
    hasMore: computed(() => Boolean(nextCursor.value)),
    recordCooking,
    refreshPending,
    loadHistory
  }
})
