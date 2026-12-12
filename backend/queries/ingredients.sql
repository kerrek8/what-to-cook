-- name: ListIngredients :many
SELECT id AS id, name AS name, category AS category,
       default_unit AS default_unit, is_pantry_essential AS is_pantry_essential,
       created_at AS created_at
FROM ingredients
ORDER BY category, name;

-- name: SearchIngredients :many
SELECT id AS id, name AS name, category AS category,
       default_unit AS default_unit, is_pantry_essential AS is_pantry_essential,
       created_at AS created_at
FROM ingredients
WHERE
    (
        sqlc.narg('query')::text IS NULL
        OR sqlc.narg('query')::text = ''
        OR name ILIKE '%' || sqlc.narg('query') || '%'
        OR ingredient_name_key(name) = ingredient_name_key(sqlc.narg('query'))
        OR to_tsvector('russian', name) @@ plainto_tsquery('russian', sqlc.narg('query'))
        OR ingredient_name_typo_match(name, sqlc.narg('query'))
    )
    AND (
        sqlc.narg('category')::text IS NULL
        OR sqlc.narg('category')::text = ''
        OR category = sqlc.narg('category')
    )
ORDER BY
    CASE
        WHEN sqlc.narg('query')::text IS NOT NULL
             AND sqlc.narg('query')::text != ''
             AND lower(translate(trim(name), 'Ёё', 'Ее')) =
                 lower(translate(trim(sqlc.narg('query')), 'Ёё', 'Ее')) THEN 0
        WHEN sqlc.narg('query')::text IS NOT NULL
             AND sqlc.narg('query')::text != ''
             AND ingredient_name_key(name) = ingredient_name_key(sqlc.narg('query')) THEN 1
        WHEN sqlc.narg('query')::text IS NOT NULL
             AND sqlc.narg('query')::text != ''
             AND (name ILIKE sqlc.narg('query') || '%'
                  OR to_tsvector('russian', name) @@ plainto_tsquery('russian', sqlc.narg('query'))) THEN 2
        WHEN sqlc.narg('query')::text IS NOT NULL
             AND sqlc.narg('query')::text != ''
             AND name ILIKE '%' || sqlc.narg('query') || '%' THEN 3
        WHEN sqlc.narg('query')::text IS NOT NULL
             AND sqlc.narg('query')::text != ''
             AND ingredient_name_typo_match(name, sqlc.narg('query')) THEN 4
        ELSE 5
    END,
    name ASC,
    id ASC
LIMIT 5;

-- name: GetIngredientByID :one
SELECT id AS id, name AS name, category AS category,
       default_unit AS default_unit, is_pantry_essential AS is_pantry_essential,
       created_at AS created_at
FROM ingredients
WHERE id = $1 LIMIT 1;

-- name: CreateIngredient :one
INSERT INTO ingredients (name, category, default_unit, is_pantry_essential)
VALUES ($1, $2, $3, $4)
RETURNING id AS id, name AS name, category AS category,
          default_unit AS default_unit, is_pantry_essential AS is_pantry_essential,
          created_at AS created_at;

-- name: GetIngredientByNameCaseInsensitive :one
SELECT id AS id, name AS name, category AS category,
       default_unit AS default_unit, is_pantry_essential AS is_pantry_essential,
       created_at AS created_at
FROM ingredients
WHERE LOWER(name) = LOWER($1)
LIMIT 1;

-- name: GetIngredientNameKey :one
SELECT ingredient_name_key($1)::text AS ingredient_key;
