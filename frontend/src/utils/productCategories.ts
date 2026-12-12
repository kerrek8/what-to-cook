import type { Component } from 'vue'
import {
  Apple,
  Beef,
  CakeSlice,
  Carrot,
  CupSoda,
  Egg,
  Fish,
  Leaf,
  Milk,
  Package,
  PackageOpen,
  Wheat
} from 'lucide-vue-next'

export interface ProductCategory {
  key: string
  label: string
  icon: Component
  rowTintClass: string
  iconColorClass: string
}

export const productCategoryCatalog: ProductCategory[] = [
  { key: 'vegetables', label: 'Овощи и зелень', icon: Carrot, rowTintClass: 'bg-green-50', iconColorClass: 'text-green-800' },
  { key: 'fruits', label: 'Фрукты и ягоды', icon: Apple, rowTintClass: 'bg-rose-50', iconColorClass: 'text-rose-800' },
  { key: 'meat', label: 'Мясо и птица', icon: Beef, rowTintClass: 'bg-red-50', iconColorClass: 'text-red-800' },
  { key: 'seafood', label: 'Рыба и морепродукты', icon: Fish, rowTintClass: 'bg-cyan-50', iconColorClass: 'text-cyan-900' },
  { key: 'dairy', label: 'Молочные продукты', icon: Milk, rowTintClass: 'bg-blue-50', iconColorClass: 'text-blue-800' },
  { key: 'eggs', label: 'Яйца', icon: Egg, rowTintClass: 'bg-amber-50', iconColorClass: 'text-amber-900' },
  { key: 'grains', label: 'Крупы и мука', icon: Wheat, rowTintClass: 'bg-yellow-50', iconColorClass: 'text-yellow-900' },
  { key: 'pantry', label: 'Бакалея и соусы', icon: Package, rowTintClass: 'bg-orange-50', iconColorClass: 'text-orange-900' },
  { key: 'spices', label: 'Специи', icon: Leaf, rowTintClass: 'bg-lime-50', iconColorClass: 'text-lime-900' },
  { key: 'desserts', label: 'Выпечка и десерты', icon: CakeSlice, rowTintClass: 'bg-pink-50', iconColorClass: 'text-pink-800' },
  { key: 'drinks', label: 'Напитки', icon: CupSoda, rowTintClass: 'bg-violet-50', iconColorClass: 'text-violet-800' },
  { key: 'other', label: 'Другое', icon: PackageOpen, rowTintClass: 'bg-stone-50', iconColorClass: 'text-stone-700' }
]

const categoryByLabel = new Map(
  productCategoryCatalog.map((category) => [category.label.toLocaleLowerCase('ru-RU'), category])
)
const categoryByKey = new Map(productCategoryCatalog.map((category) => [category.key, category]))


const legacyCategoryKeys: Record<string, string> = {
  фрукты: 'fruits',
  овощи: 'vegetables',
  мясо: 'meat',
  молочные: 'dairy',

  бакалея: 'pantry',
  'соусы и приправы': 'pantry'
}

export function getProductCategory(category?: string | null): ProductCategory {
  const normalized = category?.trim().toLocaleLowerCase('ru-RU')
  if (!normalized) return productCategoryCatalog[productCategoryCatalog.length - 1]

  const key = legacyCategoryKeys[normalized]
  if (key) {
    return categoryByKey.get(key) ?? productCategoryCatalog[productCategoryCatalog.length - 1]
  }

  return categoryByLabel.get(normalized) ?? productCategoryCatalog[productCategoryCatalog.length - 1]
}
