<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { isAxiosError } from 'axios'
import { ArrowLeft, ImagePlus, Plus, Trash2, X } from 'lucide-vue-next'
import IngredientNameInput from '@/components/common/IngredientNameInput.vue'
import { getIngredientsApi } from '@/api/ingredients'
import { createPersonalRecipeApi, type PersonalRecipeInput } from '@/api/personalRecipe'
import type { Ingredient } from '@/types/api'
import { sameIngredientIdentity } from '@/utils/ingredientIdentity'
import { useRecipeStore } from '@/stores/recipe'
import { useCookingTimerStore } from '@/stores/cookingTimer'
import { useToastStore } from '@/stores/toast'

interface IngredientRow {
  name: string
  ingredientId: number | null
  amount: string
  unit: string
  displayText: string
  criticality: 'основной' | 'важный' | 'опциональный'
}

const router = useRouter()
const recipeStore = useRecipeStore()
const cookingTimer = useCookingTimerStore()
const toast = useToastStore()
const title = ref('')
const description = ref('')
const difficulty = ref<'легко' | 'средне' | 'сложно' | ''>('')
const cookingTime = ref('')
const ingredients = ref<IngredientRow[]>([newIngredient()])
const instructions = ref([''])
const photo = ref<File | null>(null)
const photoUrl = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const instructionInputs = ref<HTMLTextAreaElement[]>([])
const ingredientCatalog = ref<Ingredient[]>([])
const isLoadingIngredients = ref(false)
const isSubmitting = ref(false)
const errors = ref<Record<string, string>>({})
const hasErrors = computed(() => Object.keys(errors.value).length > 0)

async function loadIngredientSuggestions(query: string): Promise<Ingredient[]> {
  isLoadingIngredients.value = true
  try {
    return await getIngredientsApi({ q: query })
  } catch {
    return []
  } finally {
    isLoadingIngredients.value = false
  }
}

function newIngredient(): IngredientRow {
  return { name: '', ingredientId: null, amount: '', unit: '', displayText: '', criticality: 'важный' }
}

function onIngredientSelect(index: number, ingredient: Ingredient) {
  ingredients.value[index].name = ingredient.name
  ingredients.value[index].ingredientId = ingredient.id
  if (!ingredients.value[index].unit) ingredients.value[index].unit = ingredient.defaultUnit || ''
}

function onIngredientInput(index: number, value: string) {
  ingredients.value[index].name = value
  ingredients.value[index].ingredientId = null
}

function addIngredient() {
  ingredients.value.push(newIngredient())
}

function addInstruction() {
  instructions.value.push('')
  nextTick(() => instructionInputs.value[instructions.value.length - 1]?.focus())
}

function setPhoto(file?: File) {
  if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
  photo.value = file ?? null
  photoUrl.value = file ? URL.createObjectURL(file) : ''
}

function onPhotoChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const validTypes = ['image/jpeg', 'image/png', 'image/webp']
  if (!validTypes.includes(file.type)) {
    errors.value.photo = 'Выберите изображение JPG, PNG или WebP'
    ;(event.target as HTMLInputElement).value = ''
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    errors.value.photo = 'Размер изображения не должен превышать 5 МБ'
    ;(event.target as HTMLInputElement).value = ''
    return
  }
  delete errors.value.photo
  setPhoto(file)
}

function removePhoto() {
  setPhoto()
  if (fileInput.value) fileInput.value.value = ''
  delete errors.value.photo
}

function validate(): boolean {
  const nextErrors: Record<string, string> = {}
  const cleanTitle = title.value.trim()
  if (!cleanTitle) nextErrors.title = 'Введите название рецепта'
  else if (cleanTitle.length > 255) nextErrors.title = 'Не более 255 символов'
  if (description.value.trim().length > 4000) nextErrors.description = 'Не более 4000 символов'
  if (!difficulty.value) nextErrors.difficulty = 'Выберите сложность'
  const time = Number(cookingTime.value.trim())
  if (!cookingTime.value.trim() || !Number.isInteger(time) || time <= 0 || time > 2147483647) {
    nextErrors.cookingTime = 'Укажите целое число минут больше нуля'
  }
  if (ingredients.value.length < 1 || ingredients.value.length > 100) {
    nextErrors.ingredients = 'Добавьте от 1 до 100 ингредиентов'
  }
  ingredients.value.forEach((item, index) => {
    const prefix = `ingredient-${index}`
    const name = item.name.trim()
    if (!name) nextErrors[`${prefix}-name`] = 'Введите название ингредиента'
    else if (name.length > 150) nextErrors[`${prefix}-name`] = 'Не более 150 символов'
    const amountText = item.amount.trim().replace(',', '.')
    if (amountText) {
      const amount = Number(amountText)
      if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99 || (amountText.split('.')[1]?.length ?? 0) > 2) {
        nextErrors[`${prefix}-amount`] = 'Укажите положительное количество, не более двух знаков после запятой'
      }
    }
    if (item.unit.trim().length > 20) nextErrors[`${prefix}-unit`] = 'Не более 20 символов'
    if (item.displayText.trim().length > 150) nextErrors[`${prefix}-displayText`] = 'Не более 150 символов'
  })
  ingredients.value.forEach((item, index) => {
    if (!item.name.trim()) return
    const duplicate = ingredients.value.slice(0, index).some((previous) =>
      sameIngredientIdentity(item.ingredientId, item.name.trim(), previous.ingredientId, previous.name.trim())
    )
    if (duplicate) nextErrors[`ingredient-${index}-name`] = 'Такой ингредиент уже добавлен'
  })
  if (instructions.value.length < 1 || instructions.value.length > 100) {
    nextErrors.instructions = 'Добавьте от 1 до 100 шагов'
  }
  instructions.value.forEach((step, index) => {
    if (!step.trim()) nextErrors[`instruction-${index}`] = 'Опишите шаг приготовления'
    else if (step.trim().length > 2000) nextErrors[`instruction-${index}`] = 'Не более 2000 символов'
  })
  errors.value = nextErrors
  return !hasErrors.value
}

function buildPayload(): PersonalRecipeInput {
  return {
    title: title.value.trim(),
    ...(description.value.trim() ? { description: description.value.trim() } : {}),
    difficulty: difficulty.value as PersonalRecipeInput['difficulty'],
    cooking_time_minutes: Number(cookingTime.value.trim()),
    ingredients: ingredients.value.map((item) => ({
      name: item.name.trim(),
      ...(item.ingredientId ? { ingredient_id: item.ingredientId } : {}),
      ...(item.amount.trim() ? { amount: Number(item.amount.trim().replace(',', '.')) } : {}),
      ...(item.unit.trim() ? { unit: item.unit.trim() } : {}),
      ...(item.displayText.trim() ? { display_text: item.displayText.trim() } : {}),
      criticality: item.criticality
    })),
    instructions: instructions.value.map((step) => step.trim())
  }
}

async function submit() {
  if (isSubmitting.value || !validate()) return
  isSubmitting.value = true
  try {
    const recipe = await createPersonalRecipeApi(buildPayload(), photo.value ?? undefined)
    await recipeStore.personalRecipeCreated(recipe)
    toast.show('Рецепт сохранён', 'success')
    await router.push(`/recipes/${recipe.id}`)
  } catch (error: unknown) {
    const response = isAxiosError<{ error?: string; field?: string }>(error) ? error.response : undefined
    const message = response?.data?.error || 'Не удалось сохранить рецепт. Проверьте соединение и попробуйте ещё раз.'
    const field = response?.data?.field
    if (response?.status === 400 && field) {
      const ingredientMatch = field.match(/^ingredients\[(\d+)\]\.([a-z_]+)$/)
      const instructionMatch = field.match(/^instructions\[(\d+)\]$/)
      if (field === 'title') errors.value.title = message
      else if (field === 'description') errors.value.description = message
      else if (field === 'difficulty') errors.value.difficulty = message
      else if (field === 'cooking_time_minutes') errors.value.cookingTime = message
      else if (field === 'ingredients') errors.value.ingredients = message
      else if (ingredientMatch) {
        const key = ingredientMatch[2] === 'name'
          ? `ingredient-${ingredientMatch[1]}-name`
          : `ingredient-${ingredientMatch[1]}-${ingredientMatch[2]}`
        errors.value[key] = message
      } else if (instructionMatch) {
        errors.value[`instruction-${instructionMatch[1]}`] = message
      } else {
        errors.value.server = message
      }
    } else {
      errors.value.server = message
    }
    toast.show(message, 'fail')
  } finally {
    isSubmitting.value = false
  }
}

onBeforeUnmount(() => {
  if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
})
</script>

<template>
  <main class="mx-auto w-full max-w-2xl px-4 pt-5 sm:px-6" :class="cookingTimer.isRunning ? 'pb-[calc(9rem+env(safe-area-inset-bottom,0px))]' : 'pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))]'">
    <button type="button" class="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700" @click="router.back()">
      <ArrowLeft class="h-4 w-4" /> Назад
    </button>
    <h1 class="mb-6 text-2xl font-bold tracking-tight text-slate-950">Новый рецепт</h1>
    <p v-if="errors.server" role="alert" class="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{{ errors.server }}</p>

    <form class="space-y-7" novalidate @submit.prevent="submit">
      <div class="space-y-4">
        <div>
          <label for="recipe-title" class="mb-1.5 block text-sm font-semibold text-slate-800">Название</label>
          <input id="recipe-title" v-model="title" maxlength="255" required class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="Например, овощное рагу" />
          <p v-if="errors.title" class="mt-1 text-sm text-rose-700">{{ errors.title }}</p>
        </div>
        <div>
          <label for="recipe-description" class="mb-1.5 block text-sm font-semibold text-slate-800">Описание <span class="font-normal text-slate-500">(необязательно)</span></label>
          <textarea id="recipe-description" v-model="description" maxlength="4000" rows="3" class="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="Чем особенно это блюдо?" />
          <p v-if="errors.description" class="mt-1 text-sm text-rose-700">{{ errors.description }}</p>
        </div>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label for="recipe-time" class="mb-1.5 block text-sm font-semibold text-slate-800">Время приготовления, мин</label>
            <input id="recipe-time" v-model="cookingTime" type="number" min="1" step="1" required inputmode="numeric" class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="45" />
            <p v-if="errors.cookingTime" class="mt-1 text-sm text-rose-700">{{ errors.cookingTime }}</p>
          </div>
          <div>
            <label for="recipe-difficulty" class="mb-1.5 block text-sm font-semibold text-slate-800">Сложность</label>
            <select id="recipe-difficulty" v-model="difficulty" class="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20">
              <option disabled value="">Выберите сложность</option>
              <option value="легко">Легко</option><option value="средне">Средне</option><option value="сложно">Сложно</option>
            </select>
            <p v-if="errors.difficulty" class="mt-1 text-sm text-rose-700">{{ errors.difficulty }}</p>
          </div>
        </div>
      </div>

      <section class="space-y-4" aria-labelledby="ingredients-heading">
        <div class="flex items-center justify-between gap-3">
          <h2 id="ingredients-heading" class="text-lg font-bold text-slate-950">Ингредиенты <span class="text-sm font-normal text-slate-500">на 2 порции</span></h2>
          <button type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700" @click="addIngredient"><Plus class="h-4 w-4" /> Добавить</button>
        </div>
        <p v-if="errors.ingredients" class="text-sm text-rose-700">{{ errors.ingredients }}</p>
        <div v-for="(item, index) in ingredients" :key="index" class="space-y-3 border-b border-slate-200 pb-5 last:border-0">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-slate-700">Ингредиент {{ index + 1 }}</h3>
            <button v-if="ingredients.length > 1" type="button" class="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-700" :aria-label="`Удалить ингредиент ${index + 1}`" @click="ingredients.splice(index, 1)"><Trash2 class="h-4 w-4" /></button>
          </div>
          <div>
            <label :for="`ingredient-${index}`" class="mb-1.5 block text-sm font-semibold text-slate-800">Название</label>
            <IngredientNameInput :id="`ingredient-${index}`" :model-value="item.name" :items="ingredientCatalog" :loading="isLoadingIngredients" :search="loadIngredientSuggestions" placeholder="Например, картофель" @update:model-value="onIngredientInput(index, $event)" @select="onIngredientSelect(index, $event)" />
            <p v-if="errors[`ingredient-${index}-name`]" class="mt-1 text-sm text-rose-700">{{ errors[`ingredient-${index}-name`] }}</p>
          </div>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="col-span-1">
              <label :for="`amount-${index}`" class="mb-1.5 block text-sm font-semibold text-slate-800">Количество</label>
              <input :id="`amount-${index}`" v-model="item.amount" inputmode="decimal" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="200" />
              <p v-if="errors[`ingredient-${index}-amount`]" class="col-span-2 mt-1 text-sm text-rose-700">{{ errors[`ingredient-${index}-amount`] }}</p>
            </div>
            <div class="col-span-1">
              <label :for="`unit-${index}`" class="mb-1.5 block text-sm font-semibold text-slate-800">Единица</label>
              <input :id="`unit-${index}`" v-model="item.unit" maxlength="20" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="г" />
            </div>
            <div class="col-span-2">
              <label :for="`display-text-${index}`" class="mb-1.5 block text-sm font-semibold text-slate-800">Текстовая мера <span class="font-normal text-slate-500">(необязательно)</span></label>
              <input :id="`display-text-${index}`" v-model="item.displayText" maxlength="150" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="щепотка" />
            </div>
          </div>
          <p v-if="errors[`ingredient-${index}-unit`] || errors[`ingredient-${index}-displayText`]" class="text-sm text-rose-700">{{ errors[`ingredient-${index}-unit`] || errors[`ingredient-${index}-displayText`] }}</p>
          <fieldset>
            <legend class="mb-2 text-sm font-semibold text-slate-800">Важность</legend>
            <div class="grid grid-cols-3 gap-2">
              <label v-for="choice in [{ value: 'основной', label: 'Основной' }, { value: 'важный', label: 'Важный' }, { value: 'опциональный', label: 'Необязательный' }]" :key="choice.value" class="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border px-2 text-center text-xs font-semibold transition-colors" :class="item.criticality === choice.value ? 'border-emerald-800 bg-emerald-50 text-emerald-950' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'">
                <input v-model="item.criticality" type="radio" :name="`criticality-${index}`" :value="choice.value" class="sr-only" />{{ choice.label }}
              </label>
            </div>
          </fieldset>
        </div>
      </section>

      <section class="space-y-4" aria-labelledby="instructions-heading">
        <div class="flex items-center justify-between gap-3"><h2 id="instructions-heading" class="text-lg font-bold text-slate-950">Приготовление</h2><button type="button" class="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700" @click="addInstruction"><Plus class="h-4 w-4" /> Добавить шаг</button></div>
        <p v-if="errors.instructions" class="text-sm text-rose-700">{{ errors.instructions }}</p>
        <div v-for="(step, index) in instructions" :key="index" class="flex items-start gap-2">
          <span class="mt-3 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-700">{{ index + 1 }}</span>
          <div class="min-w-0 flex-1"><label :for="`instruction-${index}`" class="sr-only">Шаг {{ index + 1 }}</label><textarea :id="`instruction-${index}`" :ref="(el) => { if (el) instructionInputs[index] = el as HTMLTextAreaElement }" v-model="instructions[index]" rows="2" maxlength="2000" class="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20" placeholder="Что нужно сделать?" /><p v-if="errors[`instruction-${index}`]" class="mt-1 text-sm text-rose-700">{{ errors[`instruction-${index}`] }}</p></div>
          <button v-if="instructions.length > 1" type="button" class="flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-700" :aria-label="`Удалить шаг ${index + 1}`" @click="instructions.splice(index, 1)"><X class="h-4 w-4" /></button>
        </div>
      </section>

      <section class="space-y-3">
        <h2 class="text-lg font-bold text-slate-950">Фото <span class="text-sm font-normal text-slate-500">(необязательно)</span></h2>
        <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" @change="onPhotoChange" />
        <div v-if="photoUrl" class="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"><img :src="photoUrl" alt="Предпросмотр фото рецепта" class="max-h-72 w-full object-contain" /><button type="button" class="absolute right-2 top-2 flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white text-slate-800 shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700" aria-label="Убрать фото" @click="removePhoto"><X class="h-5 w-5" /></button></div>
        <button v-else type="button" class="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-400 px-4 text-sm font-semibold text-slate-700 hover:border-emerald-700 hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700" @click="fileInput?.click()"><ImagePlus class="h-5 w-5" /> Добавить фото</button>
        <p class="text-sm text-slate-600">JPG, PNG или WebP, до 5 МБ</p><p v-if="errors.photo" class="text-sm text-rose-700">{{ errors.photo }}</p>
      </section>

      <button type="submit" :disabled="isSubmitting" class="flex min-h-12 w-full items-center justify-center rounded-xl bg-emerald-950 px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-emerald-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">{{ isSubmitting ? 'Сохраняем…' : 'Сохранить рецепт' }}</button>
    </form>
  </main>
</template>
