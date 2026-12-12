import { describe, it, expect, beforeEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { setActivePinia, createPinia } from 'pinia'
import { useInventoryStore } from './inventory'
import { syncServerInventory } from '@/db'
import type { InventoryItemResponse } from '@/types/inventory'
import { db } from '@/db'
import * as inventoryApi from '@/api/inventory'

const storage: Record<string, string> = {}
const mockLocalStorage = {
  getItem: (key: string) => storage[key] ?? null,
  setItem: (key: string, val: string) => {
    storage[key] = String(val)
  },
  removeItem: (key: string) => {
    delete storage[key]
  },
  clear: () => {
    Object.keys(storage).forEach((k) => delete storage[k])
  },
  key: (i: number) => Object.keys(storage)[i] ?? null,
  length: 0
}

Object.defineProperty(globalThis, 'localStorage', {
  value: mockLocalStorage,
  writable: true
})

vi.mock('@/api/inventory', () => ({
  getInventoryApi: vi.fn(),
  createInventoryApi: vi.fn(),
  updateInventoryApi: vi.fn(),
  deleteInventoryApi: vi.fn()
}))

describe('useInventoryStore', () => {
  beforeEach(async () => {
    setActivePinia(createPinia())
    await db.inventory.clear()
    vi.clearAllMocks()
  })

  it('initially has empty items', () => {
    const store = useInventoryStore()
    expect(store.items).toHaveLength(0)
    expect(store.filteredItems).toHaveLength(0)
  })

  it('adds an item to local storage and updates state', async () => {
    const store = useInventoryStore()

    await store.addItem({
      name: 'Томаты',
      category: 'Овощи',
      amount: 4,
      unit: 'шт',
      expirationDate: '2026-11-10'
    })

    expect(store.items).toHaveLength(1)
    expect(store.items[0].name).toBe('Томаты')
    expect(store.categories).toContain('Овощи и зелень')
  })

  it('filters items by search query and category', async () => {
    const store = useInventoryStore()

    await store.addItem({
      name: 'Сыр Чеддер',
      category: 'Молочные продукты',
      amount: 200,
      unit: 'г'
    })

    await store.addItem({
      name: 'Курица',
      category: 'Мясо',
      amount: 1,
      unit: 'кг'
    })

    expect(store.items).toHaveLength(2)

    store.searchQuery = 'сыр'
    expect(store.filteredItems).toHaveLength(1)
    expect(store.filteredItems[0].name).toBe('Сыр Чеддер')

    store.searchQuery = ''
    store.activeCategory = 'Мясо'
    expect(store.filteredItems).toHaveLength(1)
    expect(store.filteredItems[0].name).toBe('Курица')
  })
  it('uses one category chip for legacy and current fruit labels', async () => {
    const store = useInventoryStore()

    await store.addItem({ name: 'Яблоки', category: 'Фрукты' })
    await store.addItem({ name: 'Бананы', category: 'Фрукты и ягоды' })

    expect(store.categories).toEqual(['Фрукты и ягоды'])
    store.activeCategory = 'Фрукты и ягоды'
    expect(store.filteredItems.map((item) => item.name)).toEqual(['Яблоки', 'Бананы'])
  })


  it('deletes an item from local storage and store state', async () => {
    const store = useInventoryStore()

    const id = await store.addItem({
      name: 'Бананы',
      category: 'Фрукты',
      amount: 3,
      unit: 'шт'
    })

    expect(store.items).toHaveLength(1)

    await store.deleteItem(id)
    expect(store.items).toHaveLength(0)
  })

  it('keeps expired and expiring inventory disjoint for local and synced items', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 12, 0, 15))

    const dateAtOffset = (offset: number) => {
      const date = new Date(2026, 11, 12)
      date.setDate(date.getDate() + offset)
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    }

    try {
      const store = useInventoryStore()
      await store.addItem({
        name: 'Локальный вчера',
        category: 'Овощи',
        expirationDate: dateAtOffset(-1)
      })
      expect(store.hasExpiringProducts).toBe(false)

      await store.addItem({
        name: 'Локальный сегодня',
        category: 'Овощи',
        expirationDate: dateAtOffset(0)
      })
      await store.addItem({
        name: 'Локальный плюс три',
        category: 'Овощи',
        expirationDate: dateAtOffset(3)
      })
      await store.addItem({ name: 'Локальный без даты', category: 'Овощи' })

      const serverItems: InventoryItemResponse[] = [
        { id: 'server-today', name: 'Сервер сегодня', category: 'Овощи', in_stock: true, expiration_date: dateAtOffset(0), created_at: '2026-12-12T00:00:00Z', updated_at: '2026-12-12T00:00:00Z' },
        { id: 'server-tomorrow', name: 'Сервер завтра', category: 'Овощи', in_stock: true, expiration_date: dateAtOffset(1), created_at: '2026-12-12T00:00:00Z', updated_at: '2026-12-12T00:00:00Z' },
        { id: 'server-plus-four', name: 'Сервер плюс четыре', category: 'Овощи', in_stock: true, expiration_date: dateAtOffset(4), created_at: '2026-12-12T00:00:00Z', updated_at: '2026-12-12T00:00:00Z' }
      ]
      store.items = await syncServerInventory(serverItems)

      store.activeCategory = 'expired'
      expect(store.filteredItems.map((item) => item.name)).toEqual(['Локальный вчера'])

      store.activeCategory = 'expiring'
      expect(store.filteredItems.map((item) => item.name).sort()).toEqual([
        'Локальный сегодня',
        'Локальный плюс три',
        'Сервер сегодня',
        'Сервер завтра'
      ].sort())
      expect(store.hasExpiringProducts).toBe(true)

      store.activeCategory = 'all'
      expect(store.filteredItems.map((item) => item.name).sort()).toEqual([
        'Локальный вчера',
        'Локальный сегодня',
        'Локальный плюс три',
        'Локальный без даты',
        'Сервер сегодня',
        'Сервер завтра',
        'Сервер плюс четыре'
      ].sort())
    } finally {
      vi.useRealTimers()
    }
  })
})
