<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Ingredient } from '@/types/api'
import { getProductCategory } from '@/utils/productCategories'
import { normalizeIngredientName } from '@/utils/ingredientIdentity'

const props = withDefaults(defineProps<{
  id: string
  modelValue: string
  items: Ingredient[]
  loading?: boolean
  placeholder?: string
  search?: (query: string) => Promise<Ingredient[]>
}>(), {
  loading: false,
  placeholder: ''
})

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'select', ingredient: Ingredient): void
}>()

const root = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const activeIndex = ref(-1)
const requestSequence = ref(0)
const isSearching = ref(false)
const remoteQuery = ref('')
const remoteSuggestions = ref<Ingredient[]>([])
const query = computed(() => normalizeIngredientName(props.modelValue))
const suggestions = computed(() => {
  if (!query.value) return []
  if (remoteQuery.value === query.value) return remoteSuggestions.value.slice(0, 5)
  return props.items
    .filter((ingredient) => normalizeIngredientName(ingredient.name).includes(query.value))
    .slice(0, 5)
})
const listId = computed(() => `${props.id}-suggestions`)
const isListVisible = computed(() =>
  isOpen.value && Boolean(query.value) && (suggestions.value.length > 0 || props.loading || isSearching.value)
)

function closeSuggestions() {
  requestSequence.value++
  isSearching.value = false
  isOpen.value = false
  activeIndex.value = -1
}

async function searchFor(value: string) {
  const searchQuery = normalizeIngredientName(value)
  const request = ++requestSequence.value
  remoteQuery.value = ''
  remoteSuggestions.value = []
  if (!searchQuery || !props.search) {
    isSearching.value = false
    return
  }

  isSearching.value = true
  try {
    const results = await props.search(value.trim())
    if (request !== requestSequence.value || normalizeIngredientName(props.modelValue) !== searchQuery) return
    remoteQuery.value = searchQuery
    remoteSuggestions.value = results
  } catch {
    // Keep local matches available when the request fails.
  } finally {
    if (request === requestSequence.value) isSearching.value = false
  }
}

function handleInput(event: Event) {
  const value = (event.currentTarget as HTMLInputElement).value
  emit('update:modelValue', value)
  activeIndex.value = -1
  isOpen.value = Boolean(value.trim())
  void searchFor(value)
}

function openSuggestions() {
  isOpen.value = Boolean(query.value)
  if (isOpen.value) void searchFor(props.modelValue)
}

function selectSuggestion(ingredient: Ingredient) {
  emit('update:modelValue', ingredient.name)
  emit('select', ingredient)
  closeSuggestions()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isOpen.value) {
    event.preventDefault()
    closeSuggestions()
  } else if (event.key === 'Tab') {
    closeSuggestions()
  } else if (isListVisible.value && suggestions.value.length > 0 && event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % suggestions.value.length
  } else if (isListVisible.value && suggestions.value.length > 0 && event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = activeIndex.value <= 0 ? suggestions.value.length - 1 : activeIndex.value - 1
  } else if (isListVisible.value && event.key === 'Enter' && activeIndex.value >= 0) {
    event.preventDefault()
    const ingredient = suggestions.value[activeIndex.value]
    if (ingredient) selectSuggestion(ingredient)
  }
}

function handleFocusout(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) closeSuggestions()
}

function handleDocumentPointerdown(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node | null)) closeSuggestions()
}

onMounted(() => document.addEventListener('pointerdown', handleDocumentPointerdown, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', handleDocumentPointerdown, true))
</script>

<template>
  <div ref="root" class="relative" @focusout="handleFocusout">
    <input
      :id="id"
      :value="modelValue"
      type="text"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="isListVisible"
      :aria-controls="isListVisible ? listId : undefined"
      :aria-activedescendant="isListVisible && activeIndex >= 0 ? `${id}-option-${suggestions[activeIndex]?.id}` : undefined"
      :placeholder="placeholder"
      class="w-full min-h-11 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 focus:bg-white transition-all"
      @input="handleInput"
      @focus="openSuggestions"
      @keydown="handleKeydown"
    />

    <div v-if="isListVisible" class="absolute inset-x-0 top-full z-30 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-md overflow-hidden">
      <p v-if="(loading || isSearching) && suggestions.length === 0" role="status" class="px-3.5 py-3 text-sm text-slate-500">
        Ищем ингредиенты…
      </p>
      <div v-else :id="listId" role="listbox" class="divide-y divide-slate-100">
        <button
          v-for="(ingredient, index) in suggestions"
          :id="`${id}-option-${ingredient.id}`"
          :key="ingredient.id"
          type="button"
          role="option"
          :aria-selected="activeIndex === index"
          class="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors hover:bg-emerald-50/50"
          :class="activeIndex === index ? 'bg-emerald-50/70' : ''"
          @pointerdown.prevent
          @click="selectSuggestion(ingredient)"
        >
          <span class="text-sm font-medium text-emerald-950">{{ ingredient.name }}</span>
          <span class="shrink-0 text-xs text-slate-500">{{ getProductCategory(ingredient.category).label }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
