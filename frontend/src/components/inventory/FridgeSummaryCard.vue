<script setup lang="ts">
import { AlertTriangle, Clock, Package } from 'lucide-vue-next'
import { triggerHaptic } from '@/utils/haptics'

withDefaults(
  defineProps<{
    activeFilter?: string
  }>(),
  {
    activeFilter: 'all'
  }
)

const emit = defineEmits<{
  (e: 'select-filter', filter: string): void
}>()

function onSelect(filter: string) {
  triggerHaptic('light')
  emit('select-filter', filter)
}
</script>

<template>
  <div class="bg-white border border-slate-200/80 rounded-2xl p-1.5 shadow-xs grid grid-cols-[auto_auto_auto] gap-1">
    <button
      type="button"
      class="flex min-h-11 items-center justify-center gap-1 px-1 rounded-xl text-xs font-semibold transition-all active:scale-95 select-none whitespace-nowrap"
      :aria-pressed="activeFilter === 'all'"
      :class="activeFilter === 'all' ? 'bg-emerald-950 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-50'"
      @click="onSelect('all')"
    >
      <Package class="w-3.5 h-3.5 shrink-0" aria-hidden="true" :class="activeFilter === 'all' ? 'text-emerald-300' : 'text-slate-400'" />
      <span>Всего</span>
    </button>

    <button
      type="button"
      class="flex min-h-11 items-center justify-center gap-1 px-1 rounded-xl text-xs font-semibold transition-all active:scale-95 select-none whitespace-nowrap"
      :aria-pressed="activeFilter === 'expiring'"
      :class="activeFilter === 'expiring' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-50'"
      @click="onSelect('expiring')"
    >
      <Clock class="w-3.5 h-3.5 shrink-0" aria-hidden="true" :class="activeFilter === 'expiring' ? 'text-white' : 'text-amber-600'" />
      <span>Истекает</span>
    </button>

    <button
      type="button"
      class="flex min-h-11 items-center justify-center gap-1 px-1 rounded-xl text-xs font-semibold transition-all active:scale-95 select-none whitespace-nowrap"
      :aria-pressed="activeFilter === 'expired'"
      :class="activeFilter === 'expired' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-50'"
      @click="onSelect('expired')"
    >
      <AlertTriangle class="w-3.5 h-3.5 shrink-0" aria-hidden="true" :class="activeFilter === 'expired' ? 'text-white' : 'text-rose-500'" />
      <span>Просрочено</span>
    </button>
  </div>
</template>
