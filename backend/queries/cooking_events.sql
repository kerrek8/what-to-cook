-- name: GetCookingEventByClientID :one
SELECT id, recipe_key, completed_at
FROM cooking_events
WHERE user_id = sqlc.arg('user_id')::uuid
  AND client_id = sqlc.arg('client_id')::uuid
LIMIT 1;

-- name: CreateCookingEvent :one
INSERT INTO cooking_events (
    user_id, client_id, completed_at, recipe_key, recipe_id, title
) VALUES (
    sqlc.arg('user_id')::uuid,
    sqlc.arg('client_id')::uuid,
    sqlc.arg('completed_at')::timestamptz,
    sqlc.arg('recipe_key')::int,
    sqlc.arg('recipe_id')::int,
    sqlc.arg('title')::text
)
ON CONFLICT (user_id, client_id) DO NOTHING
RETURNING id;

-- name: AddCookingEventIngredient :exec
INSERT INTO cooking_event_ingredients (event_id, ingredient_key, name)
VALUES ($1, $2, $3)
ON CONFLICT (event_id, ingredient_key) DO NOTHING;

-- name: ListCookingEvents :many
SELECT id, recipe_id, title, completed_at
FROM cooking_events
WHERE user_id = sqlc.arg('user_id')::uuid
  AND (
      sqlc.narg('cursor_time')::timestamptz IS NULL
      OR (completed_at, id) < (sqlc.narg('cursor_time')::timestamptz, sqlc.narg('cursor_id')::uuid)
  )
ORDER BY completed_at DESC, id DESC
LIMIT sqlc.arg('page_limit')::int;

-- name: CountCookingEvents :one
SELECT COUNT(*) FROM cooking_events
WHERE user_id = sqlc.arg('user_id')::uuid;

-- name: GetMostUsedCookingIngredient :one
SELECT ingredients.name
FROM cooking_event_ingredients ingredients
JOIN cooking_events events ON events.id = ingredients.event_id
WHERE events.user_id = sqlc.arg('user_id')::uuid
GROUP BY ingredients.ingredient_key, ingredients.name
ORDER BY COUNT(*) DESC, ingredients.name ASC, ingredients.ingredient_key ASC
LIMIT 1;
