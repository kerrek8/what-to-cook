import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useCookingJournalStore } from '@/stores/cookingJournal'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/fridge'
  },
  {
    path: '/fridge',
    name: 'fridge',
    component: () => import('@/views/FridgeView.vue'),
    meta: { title: 'Холодильник' }
  },
  {
    path: '/recipes',
    name: 'recipes',
    component: () => import('@/views/RecipesView.vue'),
    meta: { title: 'Рецепты' }
  },
  {
    path: '/recipes/new',
    name: 'recipe-create',
    component: () => import('@/views/PersonalRecipeFormView.vue'),
    meta: { title: 'Новый рецепт', requiresAuth: true }
  },
  {
    path: '/profile/history',
    name: 'cooking-history',
    component: () => import('@/views/CookingHistoryView.vue'),
    meta: { title: 'История готовки', requiresAuth: true }
  },
  {
    path: '/recipes/:id',
    name: 'recipe-detail',
    component: () => import('@/views/RecipeDetailView.vue'),
    meta: { title: 'Рецепт', hideHeader: true, hideTabBar: true }
  },
  {
    path: '/recipes/:id/cook',
    name: 'cook-mode',
    component: () => import('@/views/CookModeView.vue'),
    meta: { title: 'Готовка', hideHeader: true, hideTabBar: true }
  },
  {
    path: '/shopping',
    name: 'shopping',
    component: () => import('@/views/ShoppingView.vue'),
    meta: { title: 'Список покупок' }
  },
  {
    path: '/profile',
    name: 'profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { title: 'Профиль' }
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: 'Вход', guestOnly: true, hideTabBar: true, hideHeader: true }
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { title: 'Регистрация', guestOnly: true, hideTabBar: true, hideHeader: true }
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

router.beforeEach(async (to, _from, next) => {
  const authStore = useAuthStore()

  if (!authStore.isInitialized) {
    await authStore.init()
  }
  useCookingJournalStore()

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    next({ path: '/login', query: { redirect: to.fullPath } })
    return
  }

  if (to.meta.guestOnly && authStore.isAuthenticated) {
    next({ path: '/profile' })
    return
  }

  next()
})

router.afterEach(() => {
  if (typeof document !== 'undefined') {
    const wrapper = document.querySelector('.content-wrapper')
    if (wrapper) {
      wrapper.scrollTop = 0
    }
  }
  if (typeof window !== 'undefined') {
    window.scrollTo(0, 0)
  }
})

export default router
