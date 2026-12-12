# Навигационная карта WhatCook

Документ показывает, **где искать изменения**, какие файлы связаны между собой и какие файлы генерируются автоматически. Цель — менять функциональность по доменному срезу, не просматривая весь репозиторий.

## Быстрый вход

| Задача | Начать здесь | Затем проверить |
|---|---|---|
| Запуск всего проекта | [`docker-compose.yml`](../docker-compose.yml) | `backend/Dockerfile`, `frontend/Dockerfile`, `backend/migrations/` |
| Запуск backend локально | [`backend/cmd/server/main.go`](../backend/cmd/server/main.go) | `backend/internal/config/`, `backend/internal/server/` |
| Добавить или изменить API | [`backend/internal/server/server.go`](../backend/internal/server/server.go) | `handler → service → dto → queries → store` |
| Изменить экран PWA | [`frontend/src/router/index.ts`](../frontend/src/router/index.ts) | `views → stores → api → types` |
| Изменить данные холодильника | [`frontend/src/stores/inventory.ts`](../frontend/src/stores/inventory.ts) | `frontend/src/api/inventory.ts`, `frontend/src/db/index.ts`, backend inventory-слой |
| Изменить подбор рецептов | [`frontend/src/stores/recipe.ts`](../frontend/src/stores/recipe.ts) | `frontend/src/api/recipe.ts`, `backend/internal/service/recipe_service.go` |
| Изменить схему БД | [`backend/migrations/`](../backend/migrations/), [`docs/database-schema.md`](database-schema.md) | `backend/queries/`, SQLC, DTO, сервисы, тесты |
| Изменить дизайн | [`DESIGN.md`](../DESIGN.md) | [`frontend/src/assets/`](../frontend/src/assets/), компоненты и views |
| Изменить PWA/offline | [`frontend/vite.config.ts`](../frontend/vite.config.ts) | `frontend/src/db/`, `frontend/src/stores/`, `frontend/public/` |

## Архитектурный поток

```mermaid
flowchart LR
    UI["Vue views/components"] --> Stores["Pinia stores"]
    Stores --> API["frontend/src/api"]
    Stores <--> IDB["Dexie IndexedDB"]
    API --> Router["Gin router"]
    Router --> Handler["HTTP handlers + DTO"]
    Handler --> Service["services"]
    Service --> SQLC["internal/store / SQLC"]
    SQLC --> PG[("PostgreSQL")]
    Service --> Workers["RecipeWorker / ExpirationWorker"]
    Handler --> Media["LocalStorage /uploads"]
    SW["VitePWA / Workbox"] -.-> UI
```

## Карта репозитория

```text
whatcook/
├── README.md                         # Быстрый запуск и обзор продукта
├── DESIGN.md                         # Действующие правила UI/UX
├── docker-compose.yml                # PostgreSQL → migrate → backend → frontend
├── docs/
│   ├── project-map.md                # Этот документ: навигация по изменениям
│   ├── tech-stack.md                 # Архитектура и технологический стек
│   ├── database-schema.md              # Итоговая русскоязычная схема БД и план миграции
│   ├── roadmap.md                    # История этапов и статус MVP
│   ├── improvements.md               # Список улучшений
│   ├── translation.md                # Материалы по переводу рецептов
│   ├── design-system/                # Токены и HTML-прототип
│   ├── USM.pdf                       # Пользовательские материалы
│   └── Видение.docx                  # Видение продукта
├── backend/                          # Go REST API
│   ├── cmd/server/main.go            # Точка входа, graceful shutdown, Swagger metadata
│   ├── internal/
│   │   ├── server/server.go          # Сборка зависимостей, middleware и все HTTP routes
│   │   ├── config/                   # Конфигурация и переменные окружения
│   │   ├── database/                 # pgxpool и проверка соединения
│   │   ├── handler/                  # HTTP-слой Gin, Swagger-аннотации
│   │   ├── service/                  # Бизнес-логика и фоновые воркеры
│   │   ├── dto/                      # Request/Response DTO API
│   │   ├── middleware/               # CORS и JWT auth
│   │   ├── storage/                  # Локальные файлы и обработка изображений
│   │   ├── store/                    # Сгенерированный SQLC-код; вручную не редактировать
│   │   └── pkg/                      # Переиспользуемые auth primitives: token/password
│   ├── queries/                      # Исходные SQL-запросы для SQLC
│   ├── migrations/                   # Парные *.up.sql / *.down.sql
│   ├── docs/                         # Сгенерированный Swagger/OpenAPI
│   ├── uploads/recipes/              # Локальные изображения рецептов
│   ├── sqlc.yaml                     # Конфигурация генерации SQLC
│   └── Taskfile.yml                  # build, run, migrate, generate, test, lint
└── frontend/                         # Vue 3 + Vite + Bun PWA
    ├── src/
    │   ├── main.ts                   # createApp, Pinia, Router, global CSS
    │   ├── App.vue                   # shell приложения, online sync, общие overlays
    │   ├── router/index.ts            # маршруты и navigation guards
    │   ├── views/                    # страницы, привязанные к маршрутам
    │   ├── components/               # переиспользуемые UI-компоненты
    │   ├── stores/                   # Pinia: auth, inventory, recipe, shopping, notification, timer
    │   ├── api/                      # Axios API-модули и refresh-token interceptor
    │   ├── types/                    # TypeScript-модели API и домена
    │   ├── db/                       # Dexie schema и offline repositories
    │   ├── utils/                    # freshness, push, imageUrl, haptics, scroll и т.п.
    │   └── assets/                   # main.css и design tokens
    ├── public/                       # исходные PWA-иконки и push-worker.js
    ├── vite.config.ts                # Vite, PWA/Workbox, alias @, proxy /uploads
    ├── package.json                  # Bun scripts и зависимости
    ├── Dockerfile / nginx.conf       # production image и раздача SPA
    └── dist/                         # build artifact; вручную не редактировать
```

## Backend: куда вносить изменения

### Слои

| Слой | Каталог/файл | Ответственность |
|---|---|---|
| Точка входа | `backend/cmd/server/main.go` | Загружает config, открывает БД, запускает и останавливает сервер |
| Сборка приложения | `backend/internal/server/server.go` | Создает сервисы/handlers, подключает middleware, workers и routes |
| HTTP | `backend/internal/handler/*.go` | Парсинг запросов, валидация DTO, HTTP-коды, Swagger |
| Бизнес-логика | `backend/internal/service/*.go` | Правила домена, транзакционные сценарии, внешние интеграции |
| Контракт API | `backend/internal/dto/*.go` | Входные и выходные структуры; SQLC-модели наружу не отдавать |
| База | `backend/queries/*.sql` | Исходные параметризованные SQL-запросы |
| Сгенерированный доступ к БД | `backend/internal/store/*.sql.go` | Результат SQLC; генерировать, не править вручную |
| Схема | `backend/migrations/*.up.sql`, `*.down.sql` | Таблицы, индексы, сиды и откат миграций |
| Безопасность | `backend/internal/middleware/auth.go`, `backend/internal/pkg/token/`, `password/` | JWT middleware, токены и хэширование паролей |
| Медиа | `backend/internal/storage/storage.go` | Сохранение аватаров/изображений и URL `/uploads` |
| Фоновые процессы | `backend/internal/service/recipe_worker.go`, `notification_service.go` | Инжест рецептов и Web Push по срокам годности |

### Маршруты и владельцы

Все маршруты собираются в `backend/internal/server/server.go`. Конкретная обработка находится в соответствующем `backend/internal/handler/`.

| HTTP area | Handler | Основные сервисы/данные |
|---|---|---|
| `/health` | `health.go` | проверка доступности |
| `/api/v1/auth/*` | `auth.go` | `auth_service.go`, `dto/auth.go`, `pkg/token`, `pkg/password` |
| `/api/v1/users/me*` | `user.go` | `user_service.go`, `dto/user.go`, `storage.go`, `queries/users.sql` |
| `/api/v1/ingredients*` | `ingredient.go` | `ingredient_service.go`, `dto/ingredient.go`, `queries/ingredients.sql` |
| `/api/v1/inventory*` | `inventory.go` | `inventory_service.go`, `dto/inventory.go`, `queries/inventory.sql` |
| `/api/v1/recipes`, `/mine`, `/:id`, `/:id/photo` | `recipe.go` | `recipe_service.go`, private recipe photos, `dto/recipe.go`, `queries/recipes.sql` |
| `/api/v1/recipes/match`, `/favorites` | `recipe.go` | inventory, pantry/allergen rules, shared search and favorites |
| `/api/v1/cooking-events*` | `cooking_event.go` | `cooking_event_service.go`, `dto/cooking_event.go`, `queries/cooking_events.sql` |
| `/api/v1/users/me/cooking-summary` | `user.go` | `user_service.go`, cooking-event aggregates |
| `/api/v1/shopping-list*` | `shopping.go` | `shopping_service.go`, `dto/shopping.go`, `queries/shopping.sql` |
| `/api/v1/notifications/*` | `notification.go` | `notification_service.go`, `dto/notification.go`, `queries/notifications.sql` |
| `/swagger/*` | `gin-swagger` | generated `backend/docs/` |
| `/uploads/*` | `router.Static` + `storage` | `backend/uploads/` |

### Тесты backend

Тесты лежат рядом с кодом и повторяют доменные имена: `handler/*_test.go`, `service/*_test.go`, `middleware/*_test.go`, `storage/*_test.go`, `pkg/*/*_test.go`. Сквозной сценарий — `backend/internal/server/server_test.go`.

## Frontend: куда вносить изменения

### Точка входа и маршруты

`frontend/src/main.ts` подключает `App.vue`, Pinia, Router и глобальные стили. `frontend/src/App.vue` отвечает за общий shell, online-синхронизацию холодильника/покупок, timer pill, toast и reload prompt.

| Route | View | Основные зависимости |
|---|---|---|
| `/fridge` | `FridgeView.vue` | `inventory` store, category catalog, `components/inventory/*`, API and Dexie |
| `/recipes` | `RecipesView.vue` | `recipe` store, `RecipeCard.vue`, `api/recipe.ts`; tabs for match, catalog, favorites and mine |
| `/recipes/new` | `PersonalRecipeFormView.vue` | personal recipe API, shared ingredient input, optional bounded photo |
| `/recipes/:id` | `RecipeDetailView.vue` | `recipe` store, private image loader, smart consumption and shopping actions |
| `/recipes/:id/cook` | `CookModeView.vue` | `cookingTimer` and `cookingJournal` stores, cooking UI |
| `/shopping` | `ShoppingView.vue` | `shopping` store, `components/shopping/*`, API and Dexie |
| `/profile` | `ProfileView.vue` | auth, cooking summary, notifications, avatar |
| `/profile/history` | `CookingHistoryView.vue` | paginated cooking journal and recipe snapshots |
| `/login` | `LoginView.vue` | `auth` store, `api/auth.ts` |
| `/register` | `RegisterView.vue` | `auth` store, `api/auth.ts` |

### Frontend-слои

| Слой | Каталог/файл | Ответственность |
|---|---|---|
| API transport | `src/api/client.ts` | Axios base URL, Bearer header, refresh при `401`, очередь запросов |
| API modules | `src/api/*.ts` | Endpoint-specific вызовы; здесь не размещать UI-состояние |
| Types | `src/types/*.ts`, `src/types/api.ts` | Контракты API и локальных объектов |
| Stores | `src/stores/*.ts` | Состояние, загрузка, optimistic/offline sync, бизнес-действия UI |
| Offline DB | `src/db/index.ts`, `src/db/types.ts` | Dexie tables, inventory/shopping sync, public and owner-scoped recipe caches, pending cooking-event queue |
| Views | `src/views/*.vue` | Компоновка экранов и пользовательские сценарии |
| Components | `src/components/` | Локальные UI-блоки без привязки к маршруту, где возможно |
| PWA | `vite.config.ts`, `public/push-worker.js`, `src/stores/pwa.ts`, `src/stores/notification.ts`, `src/utils/push.ts` | Service Worker, install/update, Web Push |
| Design | `src/assets/main.css`, `src/assets/tokens.css`, `DESIGN.md` | Токены, responsive/mobile-first стили, общие визуальные правила |

### Тесты frontend

Тесты `*.test.ts` и `*.spec.ts` находятся рядом с соответствующим слоем: views, stores, components, utils и db. При изменении пользовательского поведения сначала искать тест по имени view/store/component.

## Изменения по функциональным срезам

| Функция | Backend | Frontend |
|---|---|---|
| Auth | `handler/auth.go`, `service/auth_service.go`, `dto/auth.go`, `middleware/auth.go`, `pkg/token/`, `pkg/password/`, `queries/users.sql` | `api/auth.ts`, `api/client.ts`, `stores/auth.ts`, `views/LoginView.vue`, `views/RegisterView.vue`, `router/index.ts` |
| Профиль, аллергены, pantry, аватар и сводка готовки | `handler/user.go`, `service/user_service.go`, `dto/user.go`, `storage/storage.go`, `queries/users.sql`, cooking-event aggregates | `api/user.ts`, `stores/auth.ts`, `views/ProfileView.vue`, `views/CookingHistoryView.vue`, `utils/avatar.ts` |
| Холодильник | `handler/inventory.go`, `service/inventory_service.go`, `dto/inventory.go`, `queries/inventory.sql` | `api/inventory.ts`, `types/inventory.ts`, `stores/inventory.ts`, `utils/productCategories.ts`, `views/FridgeView.vue`, `components/inventory/`, `db/index.ts` |
| Рецепты, идентичность и поиск | `handler/recipe.go`, `service/recipe_service.go`, `service/personal_recipe_service.go`, `service/recipe_worker.go`, `dto/recipe.go`, `queries/recipes.sql`, migrations | `api/recipe.ts`, `types/recipe.ts`, `stores/recipe.ts`, `views/RecipesView.vue`, `PersonalRecipeFormView.vue`, `RecipeDetailView.vue`, `CookModeView.vue`, `utils/ingredientIdentity.ts`, `utils/recipeSearch.ts` |
| Журнал готовки | `handler/cooking_event.go`, `service/cooking_event_service.go`, `dto/cooking_event.go`, `queries/cooking_events.sql`, migrations | `api/cookingJournal.ts`, `stores/cookingJournal.ts`, `views/CookingHistoryView.vue`, `db/index.ts` |
| Список покупок | `handler/shopping.go`, `service/shopping_service.go`, `dto/shopping.go`, `queries/shopping.sql` | `api/shopping.ts`, `types/shopping.ts`, `stores/shopping.ts`, `views/ShoppingView.vue`, `components/shopping/`, `db/index.ts` |
| Web Push и сроки годности | `handler/notification.go`, `service/notification_service.go`, `dto/notification.go`, `queries/notifications.sql` | `api/notifications.ts`, `stores/notification.ts`, `stores/pwa.ts`, `utils/push.ts`, `public/push-worker.js` |
| Таймер готовки | — | `stores/cookingTimer.ts`, `components/common/FloatingTimerPill.vue`, `views/CookModeView.vue`, `utils/haptics.ts` |
| Общие уведомления и диалоги | — | `stores/toast.ts`, `components/common/BaseToast.vue`, `BaseConfirmDialog.vue`, `BaseBottomSheet.vue` |

## Как менять схему БД или API

1. Добавить новую парную миграцию в `backend/migrations/`; уже примененные миграции не переписывать.
2. Добавить параметризованный SQL в соответствующий `backend/queries/*.sql`.
3. Запустить `sqlc generate`; результат появится в `backend/internal/store/`.
4. Обновить DTO → service → handler → route в `backend/internal/server/server.go`.
5. Добавить Swagger-аннотации в handler и сгенерировать `backend/docs/` через `task swagger:generate`.
6. Обновить frontend `types/` → `api/` → `stores/` → view/components.
7. Обновить тесты слоя, который изменился, и тест вызывающего сценария.

## Что генерируется и не редактируется вручную

- `backend/internal/store/*.sql.go` — SQLC из `backend/queries/` и `backend/migrations/`.
- `backend/docs/*` — Swagger из Go-аннотаций.
- `frontend/dist/*` — результат `bun run build`.
- `frontend/bun.lock` — lockfile, обновляется командами Bun.
- Файлы в `backend/uploads/recipes/` — медиа-артефакты, а не место для бизнес-логики.

## Команды проверки

```bash
# Backend
cd backend
go test ./...
go vet ./...
task lint

# Frontend
cd frontend
bun run type-check
bun run test
bun run build
```

Для точечного поиска по домену используйте только связанные каталоги, например:

```bash
rg -n "shopping|Shopping" backend/internal/{handler,service,dto} backend/queries frontend/src/{api,stores,views,types}
```
