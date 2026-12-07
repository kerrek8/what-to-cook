# Схема базы данных WhatCook

## Статус

Документ описывает текущую физическую схему PostgreSQL (имена таблиц и колонок на английском) и PlantUML с русскими подписями. Миграция `000006_normalize_surrogate_keys` добавляет одиночные surrogate-ключи таблицам связей; дополнительные ограничения количества/названия и атомарное обновление pantry/allergens пока не реализованы.

## Целевые изменения нормализации

- Сохранить английские имена таблиц и полей в PostgreSQL, миграциях и SQL-запросах.
- В таблицах связей `recipe_favorites`, `user_pantry_ingredients` и `user_excluded_ingredients` добавлен одиночный `id` как PK вместо составного PK.
- Сохранены `UNIQUE` на парах (`user_id`, `recipe_id`) и (`user_id`, `ingredient_id`) для запрета дубликатов.
- В `inventory_items` и `shopping_list_items` следует обеспечить, что задан `ingredient_id` или непустое `custom_name`; оба поля могут быть заданы, это соответствует текущей логике сервиса.
- `CHECK (amount IS NULL OR amount >= 0)` в обе таблицы пока не добавлен.
- Не менять `has_custom_pantry`: сейчас `UpdatePantry` записывает флаг, поэтому его нельзя удалять без изменения поведения. Отдельно решить, нужен ли флаг или следует заменить его бизнес-логикой.
- Оставить `recipe_ingredients.display_text`: оно может хранить исходное представление ингредиента из источника, не обязательно производное значение.
- Реляционные наборы уже хранятся строками связующих таблиц (`user_*_ingredients`, `recipe_ingredients`, `recipe_favorites`) и `recipe_steps`, а не массивами/JSON-массивами.

### Выполненная миграция и оставшиеся работы

1. Миграции `000001`–`000005` не изменялись.
2. `000006_normalize_surrogate_keys.up.sql` добавляет UUID `id` с `gen_random_uuid()` в три таблицы связей, заменяет составные PK одиночными и сохраняет составные `UNIQUE`.
3. Down-миграция возвращает прежние составные PK.
4. Остаётся проверить/добавить ограничения количества и выбора названия после аудита существующих данных.
5. Остаётся сделать pantry/allergen batch updates атомарными.
6. SQLC перегенерирован; сервисные, handler и server тесты проходят.
7. Полный `go test ./...` имеет отдельный сбой `TestConfig_LoadWithGigaChat` (ожидается порт `8085`, фактически `8080`).

## Физические таблицы PostgreSQL

Имена в первом столбце — фактические английские имена схемы. Переводы используются только для представления диаграммы.

| Таблица | Основные поля |
|---|---|
| `users` | `id`, `email`, `password_hash`, `name`, `token_version`, `avatar_url`, `has_custom_pantry`, `created_at`, `updated_at` |
| `ingredients` | `id`, `name`, `category`, `default_unit`, `is_pantry_essential`, `created_at` |
| `inventory_items` | `id`, `user_id`, `ingredient_id`, `custom_name`, `amount`, `unit`, `approximate_quantity`, `in_stock`, `expiration_date`, `created_at`, `updated_at` |
| `recipes` | `id`, `title`, `description`, `cooking_time_minutes`, `difficulty`, `image_url`, `search_vector`, `created_at`, `updated_at` |
| `recipe_ingredients` | `id`, `recipe_id`, `ingredient_id`, `amount`, `unit`, `display_text`, `criticality` |
| `recipe_steps` | `id`, `recipe_id`, `step_number`, `instruction` |
| `shopping_list_items` | `id`, `user_id`, `ingredient_id`, `custom_name`, `amount`, `unit`, `is_bought`, `created_at`, `updated_at` |
| `recipe_favorites` | `id`, `user_id`, `recipe_id`, `created_at`; PK `id`, UNIQUE `(user_id, recipe_id)` |
| `user_pantry_ingredients` | `id`, `user_id`, `ingredient_id`, `created_at`; PK `id`, UNIQUE `(user_id, ingredient_id)` |
| `user_excluded_ingredients` | `id`, `user_id`, `ingredient_id`, `created_at`; PK `id`, UNIQUE `(user_id, ingredient_id)` |
| `push_subscriptions` | `id`, `user_id`, `endpoint`, `p256dh`, `auth`, `created_at` |

## PlantUML — русские подписи, не физические имена

```plantuml
@startuml
hide methods
hide stereotypes
skinparam linetype ortho

entity "Пользователи" as users {
  * идентификатор : UUID <<PK>>
  --
  * электронная_почта : VARCHAR <<UQ>>
  * хеш_пароля : VARCHAR
  * имя : VARCHAR
  версия_токена : INT
  ссылка_на_аватар : TEXT
  признак_своей_кладовой : BOOLEAN
  создано_в : TIMESTAMPTZ
  обновлено_в : TIMESTAMPTZ
}

entity "Ингредиенты" as ingredients {
  * идентификатор : INT <<PK>>
  --
  * название : VARCHAR <<UQ>>
  * категория : VARCHAR
  * единица_по_умолчанию : VARCHAR
  * базовый_продукт : BOOLEAN
  создано_в : TIMESTAMPTZ
}

entity "Продукты холодильника" as inventory {
  * идентификатор : UUID <<PK>>
  --
  * идентификатор_пользователя : UUID <<FK>>
  идентификатор_ингредиента : INT <<FK, nullable>>
  пользовательское_название : VARCHAR <<nullable>>
  количество : NUMERIC
  единица_измерения : VARCHAR
  примерное_количество : VARCHAR
  * есть_в_наличии : BOOLEAN
  срок_годности : DATE
  создано_в : TIMESTAMPTZ
  обновлено_в : TIMESTAMPTZ
}

entity "Рецепты" as recipes {
  * идентификатор : INT <<PK>>
  --
  * название : VARCHAR
  описание : TEXT
  * время_готовки_в_минутах : INT
  * сложность : VARCHAR
  ссылка_на_изображение : TEXT
  поисковый_вектор : TSVECTOR <<производный индексируемый столбец>>
  создано_в : TIMESTAMPTZ
  обновлено_в : TIMESTAMPTZ
}

entity "Ингредиенты рецептов" as recipe_ingredients {
  * идентификатор : INT <<PK>>
  --
  * идентификатор_рецепта : INT <<FK>>
  * идентификатор_ингредиента : INT <<FK>>
  количество : NUMERIC
  единица_измерения : VARCHAR
  исходный_текст : VARCHAR
  * важность : VARCHAR
  UNIQUE(идентификатор_рецепта, идентификатор_ингредиента)
}

entity "Шаги рецептов" as recipe_steps {
  * идентификатор : INT <<PK>>
  --
  * идентификатор_рецепта : INT <<FK>>
  * номер_шага : INT
  * инструкция : TEXT
  UNIQUE(идентификатор_рецепта, номер_шага)
}

entity "Позиции списка покупок" as shopping {
  * идентификатор : UUID <<PK>>
  --
  * идентификатор_пользователя : UUID <<FK>>
  идентификатор_ингредиента : INT <<FK, nullable>>
  пользовательское_название : VARCHAR <<nullable>>
  количество : NUMERIC
  единица_измерения : VARCHAR
  * куплено : BOOLEAN
  создано_в : TIMESTAMPTZ
  обновлено_в : TIMESTAMPTZ
}

entity "Избранные рецепты" as favorites {
  * идентификатор : UUID <<PK, целевой>>
  --
  * идентификатор_пользователя : UUID <<FK>>
  * идентификатор_рецепта : INT <<FK>>
  создано_в : TIMESTAMPTZ
  UNIQUE(идентификатор_пользователя, идентификатор_рецепта)
}

entity "Ингредиенты кладовой пользователя" as pantry {
  * идентификатор : UUID <<PK, целевой>>
  --
  * идентификатор_пользователя : UUID <<FK>>
  * идентификатор_ингредиента : INT <<FK>>
  создано_в : TIMESTAMPTZ
  UNIQUE(идентификатор_пользователя, идентификатор_ингредиента)
}

entity "Исключённые ингредиенты пользователя" as excluded {
  * идентификатор : UUID <<PK, целевой>>
  --
  * идентификатор_пользователя : UUID <<FK>>
  * идентификатор_ингредиента : INT <<FK>>
  создано_в : TIMESTAMPTZ
  UNIQUE(идентификатор_пользователя, идентификатор_ингредиента)
}

entity "Push-подписки" as push {
  * идентификатор : UUID <<PK>>
  --
  * идентификатор_пользователя : UUID <<FK>>
  * адрес_подписки : TEXT <<UQ>>
  * ключ_клиента : TEXT
  * ключ_авторизации : TEXT
  создано_в : TIMESTAMPTZ
}

users ||--o{ inventory
users ||--o{ shopping
users ||--o{ favorites
users ||--o{ pantry
users ||--o{ excluded
users ||--o{ push

ingredients |o--o{ inventory
ingredients |o--o{ shopping
ingredients ||--o{ recipe_ingredients
ingredients ||--o{ pantry
ingredients ||--o{ excluded

recipes ||--o{ recipe_ingredients
recipes ||--o{ recipe_steps
recipes ||--o{ favorites
@enduml
```
