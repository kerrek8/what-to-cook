import { onUnmounted, ref, watch, type Ref } from 'vue'
import { apiClient } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { getImageUrl } from '@/utils/imageUrl'
import type { RecipeResponse } from '@/types/recipe'

export function useRecipeImage(recipe: Readonly<Ref<RecipeResponse | null | undefined>>) {
  const auth = useAuthStore()
  const imageUrl = ref('')
  const imageError = ref(false)
  let objectUrl: string | null = null
  let requestVersion = 0

  function releaseObjectUrl() {
    if (!objectUrl) return
    URL.revokeObjectURL(objectUrl)
    objectUrl = null
  }

  watch(
    () => [recipe.value?.image_url, recipe.value?.is_personal, auth.user?.id] as const,
    async ([path, isPersonal, ownerId]) => {
      const version = ++requestVersion
      releaseObjectUrl()
      imageUrl.value = ''
      imageError.value = false
      if (!path) return
      if (!isPersonal) {
        imageUrl.value = getImageUrl(path)
        return
      }
      if (!ownerId) {
        imageError.value = true
        return
      }
      try {
        const { data } = await apiClient.get<Blob>(path, { responseType: 'blob' })
        if (version !== requestVersion || ownerId !== auth.user?.id) return
        objectUrl = URL.createObjectURL(data)
        imageUrl.value = objectUrl
      } catch {
        if (version === requestVersion) imageError.value = true
      }
    },
    { immediate: true }
  )

  onUnmounted(() => {
    requestVersion++
    releaseObjectUrl()
  })

  return { imageUrl, imageError }
}
