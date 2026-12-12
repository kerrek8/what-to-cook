<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { ChevronLeft, ChevronRight, Clock3 } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useCookingJournalStore } from '@/stores/cookingJournal'

const auth = useAuthStore()
const journal = useCookingJournalStore()

function formatCompletedAt(value: string): string {
  const date = new Date(value)
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(date)
}

onMounted(() => {
  if (auth.isAuthenticated) {
    void journal.loadHistory()
    void journal.refreshPending()
  }
})
</script>

<template>
  <main class="min-h-full px-4 pt-3 pb-28 flex flex-col gap-4">
    <header class="flex items-center gap-3">
      <RouterLink to="/profile" aria-label="Назад в профиль" class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full text-emerald-950 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800">
        <ChevronLeft class="w-5 h-5" />
      </RouterLink>
      <h1 class="text-xl font-bold text-slate-950">История готовки</h1>
    </header>

    <p v-if="!auth.isAuthenticated" class="text-sm text-slate-600">
      Войдите, чтобы сохранять историю готовки.
    </p>

    <template v-else>
      <p v-if="journal.pendingCount" class="text-xs text-amber-800">
        Ожидает синхронизации: {{ journal.pendingCount }}
      </p>
      <p v-if="journal.syncError" class="text-xs text-slate-600">
        Не удалось синхронизировать часть приготовлений. Они останутся на этом устройстве до повторной отправки.
      </p>
      <section v-if="journal.rejectedEvents.length" aria-label="Не удалось записать готовку" class="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
        <div v-for="event in journal.rejectedEvents" :key="event.clientId" class="flex items-start justify-between gap-3">
          <p class="text-sm text-rose-800">{{ event.message }}</p>
          <button type="button" class="min-h-11 shrink-0 px-3 text-sm font-semibold text-rose-900 underline underline-offset-2" @click="journal.removeRejectedEvent(event.clientId)">
            Убрать
          </button>
        </div>
      </section>

      <div v-if="journal.isLoadingHistory" role="status" class="py-8 text-center text-sm text-slate-500">
        Загружаем историю…
      </div>
      <div v-else-if="journal.historyError && journal.history.length === 0" class="py-8 text-center">
        <p class="text-sm text-slate-700">Не удалось загрузить историю готовки.</p>
        <button type="button" class="mt-3 min-h-11 px-4 rounded-xl text-sm font-semibold text-emerald-950 underline underline-offset-4" @click="journal.loadHistory()">
          Повторить
        </button>
      </div>
      <div v-else-if="journal.history.length === 0" class="py-8 text-center text-sm text-slate-600">
        История пока пуста. Нажмите «Завершить готовку», чтобы сохранить приготовление.
      </div>
      <ol v-else class="divide-y divide-slate-200">
        <li v-for="event in journal.history" :key="event.id" class="py-4 first:pt-1">
          <RouterLink
            v-if="event.recipe_id !== null"
            :to="`/recipes/${event.recipe_id}`"
            class="group flex items-start justify-between gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800"
          >
            <span class="min-w-0">
              <span class="block break-words text-sm font-semibold text-slate-900">{{ event.title }}</span>
              <span class="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                <Clock3 class="w-3.5 h-3.5 shrink-0" />{{ formatCompletedAt(event.completed_at) }}
              </span>
            </span>
            <ChevronRight class="mt-1 w-4 h-4 shrink-0 text-slate-400 group-hover:text-emerald-800" />
          </RouterLink>
          <div v-else class="min-w-0">
            <p class="break-words text-sm font-semibold text-slate-700">{{ event.title }}</p>
            <p class="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <Clock3 class="w-3.5 h-3.5 shrink-0" />{{ formatCompletedAt(event.completed_at) }}
            </p>
          </div>
        </li>
      </ol>

      <div v-if="journal.historyError && journal.history.length" class="text-center">
        <p class="text-sm text-slate-600">Не удалось загрузить следующую часть истории.</p>
        <button type="button" class="mt-2 min-h-11 px-4 text-sm font-semibold text-emerald-950 underline underline-offset-4" @click="journal.loadHistory(false)">
          Повторить
        </button>
      </div>
      <button
        v-else-if="journal.hasMore"
        type="button"
        class="min-h-11 self-center px-4 rounded-xl text-sm font-semibold text-emerald-950 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-800 disabled:opacity-60"
        :disabled="journal.isLoadingMore"
        @click="journal.loadHistory(false)"
      >
        {{ journal.isLoadingMore ? 'Загружаем…' : 'Показать ещё' }}
      </button>
    </template>
  </main>
</template>
