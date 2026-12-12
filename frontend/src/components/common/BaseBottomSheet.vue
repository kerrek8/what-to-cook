<script setup lang="ts">
import { ref, watch, onUnmounted } from 'vue'
import { X } from 'lucide-vue-next'
import { registerModalOpen, registerModalClose } from '@/utils/modalStack'
import { shouldDismissBottomSheet } from '@/utils/bottomSheetGesture'

const props = withDefaults(
  defineProps<{
    show: boolean
    title?: string
    showClose?: boolean
    swipeFromContent?: boolean
  }>(),
  {
    title: '',
    showClose: true,
    swipeFromContent: false
  }
)

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'close'): void
}>()

let hasPushedHistory = false
const dialogRef = ref<HTMLDivElement | null>(null)
const dragHandleRef = ref<HTMLDivElement | null>(null)
const scrollContentRef = ref<HTMLDivElement | null>(null)
const dragOffsetY = ref(0)
const isDragging = ref(false)
let touchStartX = 0
let touchStartY = 0
let touchActive = false
let gestureIgnored = false
let startedInContent = false
let suppressNextClick = false

function resetGesture() {
  touchActive = false
  gestureIgnored = false
  startedInContent = false
  isDragging.value = false
  dragOffsetY.value = 0
}

function onTouchStart(e: TouchEvent) {
  if (e.touches.length !== 1) {
    resetGesture()
    return
  }

  const target = e.target instanceof Element ? e.target : null
  const fromHandle = !!target && !!dragHandleRef.value?.contains(target)
  if (!fromHandle && !props.swipeFromContent) return
  if (target?.closest('input, textarea, select, [contenteditable="true"], [role="listbox"]')) return

  startedInContent = !!target && !!scrollContentRef.value?.contains(target)
  if (startedInContent && (scrollContentRef.value?.scrollTop ?? 0) > 0) {
    gestureIgnored = true
    return
  }

  touchStartX = e.touches[0].clientX
  touchStartY = e.touches[0].clientY
  touchActive = true
  gestureIgnored = false
  dragOffsetY.value = 0
}

function onTouchMove(e: TouchEvent) {
  if (!touchActive) return
  if (e.touches.length !== 1) {
    resetGesture()
    return
  }
  if (gestureIgnored) return

  const deltaX = e.touches[0].clientX - touchStartX
  const deltaY = e.touches[0].clientY - touchStartY
  if (!isDragging.value) {
    if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) <= 8) return
    if (deltaY <= Math.abs(deltaX) || (startedInContent && (scrollContentRef.value?.scrollTop ?? 0) > 0)) {
      gestureIgnored = true
      return
    }
    isDragging.value = true
  }

  if (e.cancelable) e.preventDefault()
  dragOffsetY.value = Math.max(0, deltaY)
}

function onTouchEnd() {
  if (!touchActive) return
  const dragged = isDragging.value
  if (dragged) {
    suppressNextClick = true
    window.setTimeout(() => { suppressNextClick = false }, 0)
  }
  if (dragged && shouldDismissBottomSheet(dragOffsetY.value)) close()
  resetGesture()
}

function onTouchCancel() {
  resetGesture()
}

function onHandleClick() {
  close()
}

function onDialogClickCapture(e: MouseEvent) {
  if (!suppressNextClick) return
  suppressNextClick = false
  e.preventDefault()
  e.stopPropagation()
}

function close() {
  emit('update:show', false)
  emit('close')
}

function onPopState() {
  if (props.show) {
    hasPushedHistory = false
    close()
  }
}

watch(
  () => props.show,
  (val) => {
    if (!val) resetGesture()
    if (typeof window === 'undefined') return

    if (val) {
      registerModalOpen()
      document.body.style.overflow = 'hidden'
      // Push state so Android/browser back gesture closes the bottom sheet instead of exiting/navigating
      try {
        window.history.pushState({ bottomSheetOpen: true }, '')
        hasPushedHistory = true
        window.addEventListener('popstate', onPopState)
      } catch {
        // Fallback if pushState fails in restricted sandbox
      }
    } else {
      registerModalClose()
      document.body.style.overflow = ''
      window.removeEventListener('popstate', onPopState)
      if (hasPushedHistory) {
        hasPushedHistory = false
        try {
          window.history.back()
        } catch {
          // Ignored
        }
      }
    }
  }
)

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    if (props.show) {
      registerModalClose()
    }
    document.body.style.overflow = ''
    window.removeEventListener('popstate', onPopState)
    if (hasPushedHistory) {
      hasPushedHistory = false
      try {
        window.history.back()
      } catch {
        // Ignored
      }
    }
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="show"
        class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm"
        @click="close"
      />
    </Transition>

    <Transition
      enter-active-class="transition duration-300 cubic-bezier(0.16, 1, 0.3, 1)"
      enter-from-class="translate-y-full"
      enter-to-class="translate-y-0"
      leave-active-class="transition duration-200 ease-in"
      leave-from-class="translate-y-0"
      leave-to-class="translate-y-full"
    >
      <div
        v-if="show"
        class="fixed inset-x-0 bottom-0 z-50 app-frame-width bg-white rounded-t-3xl shadow-elevated overflow-hidden max-h-[90vh] flex flex-col safe-area-bottom will-change-transform"
        :style="dragOffsetY > 0 ? { transform: `translateY(${dragOffsetY}px)`, transition: isDragging ? 'none' : 'transform 0.2s ease-out' } : undefined"
        ref="dialogRef"
        @touchstart="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchCancel"
        @click.capture="onDialogClickCapture"
        role="dialog"
        aria-modal="true"
      >
        <!-- Drag Handle with swipe-to-dismiss gesture -->
        <div ref="dragHandleRef"
          class="pt-3 pb-2 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none"
          @click="onHandleClick"
        >
          <div class="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        <!-- Header -->
        <div v-if="title || $slots.header || showClose" class="px-4 py-3 flex items-center justify-between border-b border-slate-100">
          <slot name="header">
            <h2 class="text-lg font-bold text-slate-900">{{ title }}</h2>
          </slot>
          <button
            v-if="showClose"
            type="button"
            class="p-1.5 -mr-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Закрыть"
            @click="close"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Content -->
        <div ref="scrollContentRef" class="px-4 py-4 overflow-y-auto flex-1">
          <slot />
        </div>

        <!-- Footer -->
        <div v-if="$slots.footer" class="px-4 py-3 border-t border-slate-100 bg-slate-50/50">
          <slot name="footer" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
