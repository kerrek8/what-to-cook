-- name: ListShoppingItemsByUserID :many
SELECT 
    s.id AS id,
    s.user_id AS user_id,
    s.ingredient_id AS ingredient_id,
    s.custom_name AS custom_name,
    s.amount AS amount,
    s.unit AS unit,
    s.is_bought AS is_bought,
    s.created_at AS created_at,
    s.updated_at AS updated_at,
    COALESCE(s.custom_name, ing.name, '') AS ingredient_name,
    ing.category AS ingredient_category,
    ing.default_unit AS ingredient_default_unit,
    ingredient_name_key(COALESCE(s.custom_name, ing.name, '')) AS ingredient_key
FROM shopping_list_items s
LEFT JOIN ingredients ing ON ing.id = s.ingredient_id
WHERE s.user_id = $1
ORDER BY 
    s.is_bought ASC,
    s.created_at DESC;

-- name: GetShoppingItemByIDAndUserID :one
SELECT 
    s.id AS id,
    s.user_id AS user_id,
    s.ingredient_id AS ingredient_id,
    s.custom_name AS custom_name,
    s.amount AS amount,
    s.unit AS unit,
    s.is_bought AS is_bought,
    s.created_at AS created_at,
    s.updated_at AS updated_at,
    COALESCE(s.custom_name, ing.name, '') AS ingredient_name,
    ing.category AS ingredient_category,
    ing.default_unit AS ingredient_default_unit,
    ingredient_name_key(COALESCE(s.custom_name, ing.name, '')) AS ingredient_key
FROM shopping_list_items s
LEFT JOIN ingredients ing ON ing.id = s.ingredient_id
WHERE s.id = $1 AND s.user_id = $2
LIMIT 1;

-- name: CreateShoppingItem :one
INSERT INTO shopping_list_items (
    user_id,
    ingredient_id,
    custom_name,
    amount,
    unit,
    is_bought
) VALUES (
    $1, $2, $3, $4, $5, $6
)
RETURNING
    id AS id,
    user_id AS user_id,
    ingredient_id AS ingredient_id,
    custom_name AS custom_name,
    amount AS amount,
    unit AS unit,
    is_bought AS is_bought,
    created_at AS created_at,
    updated_at AS updated_at;

-- name: UpdateShoppingItem :one
UPDATE shopping_list_items
SET 
    ingredient_id = COALESCE(sqlc.narg('ingredient_id'), ingredient_id),
    custom_name = COALESCE(sqlc.narg('custom_name'), custom_name),
    amount = sqlc.narg('amount'),
    unit = sqlc.narg('unit'),
    is_bought = COALESCE(sqlc.narg('is_bought'), is_bought),
    updated_at = NOW()
WHERE id = sqlc.arg('id') AND user_id = sqlc.arg('user_id')
RETURNING
    id AS id,
    user_id AS user_id,
    ingredient_id AS ingredient_id,
    custom_name AS custom_name,
    amount AS amount,
    unit AS unit,
    is_bought AS is_bought,
    created_at AS created_at,
    updated_at AS updated_at;

-- name: SetShoppingItemBoughtStatus :one
UPDATE shopping_list_items
SET 
    is_bought = $3,
    updated_at = NOW()
WHERE id = $1 AND user_id = $2
RETURNING
    id AS id,
    user_id AS user_id,
    ingredient_id AS ingredient_id,
    custom_name AS custom_name,
    amount AS amount,
    unit AS unit,
    is_bought AS is_bought,
    created_at AS created_at,
    updated_at AS updated_at;

-- name: DeleteShoppingItem :exec
DELETE FROM shopping_list_items
WHERE id = $1 AND user_id = $2;

-- name: TransferBoughtItemsToInventory :many
WITH moved AS (
    DELETE FROM shopping_list_items s
    WHERE s.user_id = $1 AND s.is_bought = TRUE
    RETURNING
        s.user_id,
        s.ingredient_id,
        s.custom_name,
        s.amount,
        s.unit
)
INSERT INTO inventory_items (
    user_id,
    ingredient_id,
    custom_name,
    amount,
    unit,
    in_stock
)
SELECT 
    m.user_id,
    m.ingredient_id,
    m.custom_name,
    m.amount,
    m.unit,
    TRUE
FROM moved m
RETURNING
    id AS id,
    user_id AS user_id,
    ingredient_id AS ingredient_id,
    custom_name AS custom_name,
    amount AS amount,
    unit AS unit,
    approximate_quantity AS approximate_quantity,
    in_stock AS in_stock,
    expiration_date AS expiration_date,
    created_at AS created_at,
    updated_at AS updated_at,
    category_override AS category_override;

-- name: DeleteBoughtShoppingItemsByUserID :exec
DELETE FROM shopping_list_items
WHERE user_id = $1 AND is_bought = TRUE;

-- name: GetShoppingItemByIngredientAndUserID :one
SELECT
    s.id AS id,
    s.user_id AS user_id,
    s.ingredient_id AS ingredient_id,
    s.custom_name AS custom_name,
    s.amount AS amount,
    s.unit AS unit,
    s.is_bought AS is_bought,
    s.created_at AS created_at,
    s.updated_at AS updated_at
FROM shopping_list_items s
WHERE s.user_id = $1 AND s.ingredient_id = $2 AND s.is_bought = FALSE
LIMIT 1;

-- name: GetShoppingItemByIngredientKeyAndUserID :one
SELECT
    s.id AS id,
    s.user_id AS user_id,
    s.ingredient_id AS ingredient_id,
    s.custom_name AS custom_name,
    s.amount AS amount,
    s.unit AS unit,
    s.is_bought AS is_bought,
    s.created_at AS created_at,
    s.updated_at AS updated_at
FROM shopping_list_items s
LEFT JOIN ingredients ing ON ing.id = s.ingredient_id
WHERE s.user_id = $1
  AND s.is_bought = FALSE
  AND ingredient_name_key(COALESCE(s.custom_name, ing.name, '')) = sqlc.arg('ingredient_key')::text
LIMIT 1;
