-- name: ListRecipes :many
SELECT
    r.id AS id,
    r.title AS title,
    r.description AS description,
    r.cooking_time_minutes AS cooking_time_minutes,
    r.difficulty AS difficulty,
    r.image_url AS image_url,
    r.created_at AS created_at,
    r.updated_at AS updated_at,
    r.search_vector AS search_vector,
    r.owner_id AS owner_id
FROM recipes r
WHERE r.owner_id IS NULL
  AND (
      sqlc.narg('query')::text IS NULL OR sqlc.narg('query')::text = ''
      OR EXISTS (
          SELECT 1 FROM search_recipe_ids(sqlc.narg('query')::text) found
          WHERE found.recipe_id = r.id
      )
  )
  AND (sqlc.narg('difficulty')::text IS NULL OR sqlc.narg('difficulty')::text = '' OR r.difficulty = sqlc.narg('difficulty'))
  AND (sqlc.narg('max_time')::int IS NULL OR sqlc.narg('max_time')::int = 0 OR r.cooking_time_minutes <= sqlc.narg('max_time'))
  AND (sqlc.narg('min_time')::int IS NULL OR sqlc.narg('min_time')::int = 0 OR r.cooking_time_minutes >= sqlc.narg('min_time'))
ORDER BY r.title ASC
LIMIT sqlc.arg('limit_val') OFFSET sqlc.arg('offset_val');

-- name: ListAllRecipesForMatch :many
SELECT r.id AS id, r.title AS title, r.description AS description,
       r.cooking_time_minutes AS cooking_time_minutes, r.difficulty AS difficulty,
       r.image_url AS image_url, r.created_at AS created_at,
       r.updated_at AS updated_at, r.search_vector AS search_vector,
       r.owner_id AS owner_id
FROM recipes r
WHERE (r.owner_id IS NULL OR r.owner_id = sqlc.arg('user_id')::uuid)
  AND (
      sqlc.narg('query')::text IS NULL OR sqlc.narg('query')::text = ''
      OR EXISTS (
          SELECT 1 FROM search_recipe_ids(sqlc.narg('query')::text) found
          WHERE found.recipe_id = r.id
      )
  )
  AND (sqlc.narg('difficulty')::text IS NULL OR sqlc.narg('difficulty')::text = '' OR r.difficulty = sqlc.narg('difficulty'))
  AND (sqlc.narg('max_time')::int IS NULL OR sqlc.narg('max_time')::int = 0 OR r.cooking_time_minutes <= sqlc.narg('max_time'))
  AND (sqlc.narg('min_time')::int IS NULL OR sqlc.narg('min_time')::int = 0 OR r.cooking_time_minutes >= sqlc.narg('min_time'))
ORDER BY r.id ASC;

-- name: CountRecipes :one
SELECT COUNT(*) FROM recipes r
WHERE r.owner_id IS NULL
  AND (
      sqlc.narg('query')::text IS NULL OR sqlc.narg('query')::text = ''
      OR EXISTS (
          SELECT 1 FROM search_recipe_ids(sqlc.narg('query')::text) found
          WHERE found.recipe_id = r.id
      )
  )
  AND (sqlc.narg('difficulty')::text IS NULL OR sqlc.narg('difficulty')::text = '' OR r.difficulty = sqlc.narg('difficulty'))
  AND (sqlc.narg('max_time')::int IS NULL OR sqlc.narg('max_time')::int = 0 OR r.cooking_time_minutes <= sqlc.narg('max_time'))
  AND (sqlc.narg('min_time')::int IS NULL OR sqlc.narg('min_time')::int = 0 OR r.cooking_time_minutes >= sqlc.narg('min_time'));

-- name: GetRecipeByID :one
SELECT id AS id, title AS title, description AS description,
       cooking_time_minutes AS cooking_time_minutes, difficulty AS difficulty,
       image_url AS image_url, created_at AS created_at,
       updated_at AS updated_at, search_vector AS search_vector,
       owner_id AS owner_id
FROM recipes WHERE id = $1 LIMIT 1;

-- name: GetVisibleRecipeByID :one
SELECT r.id AS id, r.title AS title, r.description AS description,
       r.cooking_time_minutes AS cooking_time_minutes, r.difficulty AS difficulty,
       r.image_url AS image_url, r.created_at AS created_at,
       r.updated_at AS updated_at, r.search_vector AS search_vector,
       r.owner_id AS owner_id
FROM recipes r
WHERE r.id = sqlc.arg('id')::int
  AND (r.owner_id IS NULL OR r.owner_id = sqlc.narg('user_id')::uuid)
LIMIT 1;

-- name: ListMyRecipes :many
SELECT r.id AS id, r.title AS title, r.description AS description,
       r.cooking_time_minutes AS cooking_time_minutes, r.difficulty AS difficulty,
       r.image_url AS image_url, r.created_at AS created_at,
       r.updated_at AS updated_at, r.search_vector AS search_vector,
       r.owner_id AS owner_id
FROM recipes r
WHERE r.owner_id = sqlc.arg('owner_id')::uuid
  AND (
      sqlc.narg('query')::text IS NULL OR sqlc.narg('query')::text = ''
      OR EXISTS (
          SELECT 1 FROM search_recipe_ids(sqlc.narg('query')::text) found
          WHERE found.recipe_id = r.id
      )
  )
  AND (sqlc.narg('difficulty')::text IS NULL OR sqlc.narg('difficulty')::text = '' OR r.difficulty = sqlc.narg('difficulty'))
  AND (sqlc.narg('max_time')::int IS NULL OR sqlc.narg('max_time')::int = 0 OR r.cooking_time_minutes <= sqlc.narg('max_time'))
  AND (sqlc.narg('min_time')::int IS NULL OR sqlc.narg('min_time')::int = 0 OR r.cooking_time_minutes >= sqlc.narg('min_time'))
ORDER BY r.id DESC
LIMIT sqlc.arg('limit_val') OFFSET sqlc.arg('offset_val');

-- name: CountMyRecipes :one
SELECT COUNT(*) FROM recipes r
WHERE r.owner_id = sqlc.arg('owner_id')::uuid
  AND (
      sqlc.narg('query')::text IS NULL OR sqlc.narg('query')::text = ''
      OR EXISTS (
          SELECT 1 FROM search_recipe_ids(sqlc.narg('query')::text) found
          WHERE found.recipe_id = r.id
      )
  )
  AND (sqlc.narg('difficulty')::text IS NULL OR sqlc.narg('difficulty')::text = '' OR r.difficulty = sqlc.narg('difficulty'))
  AND (sqlc.narg('max_time')::int IS NULL OR sqlc.narg('max_time')::int = 0 OR r.cooking_time_minutes <= sqlc.narg('max_time'))
  AND (sqlc.narg('min_time')::int IS NULL OR sqlc.narg('min_time')::int = 0 OR r.cooking_time_minutes >= sqlc.narg('min_time'));

-- name: GetRecipeIngredients :many
SELECT ri.id AS id, ri.recipe_id AS recipe_id,
       COALESCE(ri.ingredient_id, 0)::int AS ingredient_id, ri.amount AS amount,
       ri.unit AS unit, ri.display_text AS display_text,
       ri.criticality AS criticality, COALESCE(ri.custom_name, ing.name) AS ingredient_name,
       ingredient_name_key(COALESCE(ri.custom_name, ing.name)) AS ingredient_key,
       COALESCE(ing.category, 'Другое') AS ingredient_category,
       COALESCE(ing.default_unit, '') AS ingredient_default_unit,
       COALESCE(ing.is_pantry_essential, false) AS is_pantry_essential
FROM recipe_ingredients ri
LEFT JOIN ingredients ing ON ing.id = ri.ingredient_id
WHERE ri.recipe_id = $1
ORDER BY CASE ri.criticality
        WHEN 'основной' THEN 1 WHEN 'важный' THEN 2 WHEN 'опциональный' THEN 3 ELSE 4
    END, COALESCE(ri.custom_name, ing.name) ASC;

-- name: GetRecipeIngredientsForRecipeIDs :many
SELECT ri.id AS id, ri.recipe_id AS recipe_id,
       COALESCE(ri.ingredient_id, 0)::int AS ingredient_id, ri.amount AS amount,
       ri.unit AS unit, ri.display_text AS display_text,
       ri.criticality AS criticality, COALESCE(ri.custom_name, ing.name) AS ingredient_name,
       ingredient_name_key(COALESCE(ri.custom_name, ing.name)) AS ingredient_key,
       COALESCE(ing.category, 'Другое') AS ingredient_category,
       COALESCE(ing.default_unit, '') AS ingredient_default_unit,
       COALESCE(ing.is_pantry_essential, false) AS is_pantry_essential
FROM recipe_ingredients ri
LEFT JOIN ingredients ing ON ing.id = ri.ingredient_id
WHERE ri.recipe_id = ANY(sqlc.arg('recipe_ids')::int[])
ORDER BY ri.recipe_id, CASE ri.criticality
        WHEN 'основной' THEN 1 WHEN 'важный' THEN 2 WHEN 'опциональный' THEN 3 ELSE 4
    END, COALESCE(ri.custom_name, ing.name) ASC;
-- name: CountTotalRecipes :one
SELECT COUNT(*) FROM recipes WHERE owner_id IS NULL;

-- name: AddRecipeIngredient :one
INSERT INTO recipe_ingredients (
    recipe_id, ingredient_id, amount,
    unit, display_text, criticality
) VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (recipe_id, ingredient_id) DO UPDATE SET
    amount = EXCLUDED.amount, unit = EXCLUDED.unit,
    display_text = EXCLUDED.display_text, criticality = EXCLUDED.criticality
RETURNING id AS id, recipe_id AS recipe_id,
          ingredient_id AS ingredient_id, amount AS amount,
          unit AS unit, display_text AS display_text,
          criticality AS criticality;

-- name: AddCustomRecipeIngredient :exec
INSERT INTO recipe_ingredients (
    recipe_id, ingredient_id, custom_name, amount,
    unit, display_text, criticality
) VALUES ($1, NULL, $2, $3, $4, $5, $6);

-- name: DeleteRecipeIngredients :exec
DELETE FROM recipe_ingredients WHERE recipe_id = $1;

-- name: AddRecipeFavorite :exec
INSERT INTO recipe_favorites (user_id, recipe_id)
VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: RemoveRecipeFavorite :exec
DELETE FROM recipe_favorites
WHERE user_id = $1 AND recipe_id = $2;

-- name: ListUserFavoriteRecipeIDs :many
SELECT rf.recipe_id AS recipe_id
FROM recipe_favorites rf
JOIN recipes r ON r.id = rf.recipe_id
WHERE rf.user_id = $1 AND (r.owner_id IS NULL OR r.owner_id = $1);

-- name: ListFavoriteRecipes :many
SELECT r.id AS id, r.title AS title, r.description AS description,
       r.cooking_time_minutes AS cooking_time_minutes, r.difficulty AS difficulty,
       r.image_url AS image_url, r.created_at AS created_at,
       r.updated_at AS updated_at, r.search_vector AS search_vector,
       r.owner_id AS owner_id
FROM recipes r
JOIN recipe_favorites rf ON rf.recipe_id = r.id
WHERE rf.user_id = sqlc.arg('user_id')::uuid
  AND (r.owner_id IS NULL OR r.owner_id = sqlc.arg('user_id')::uuid)
  AND (
      sqlc.narg('query')::text IS NULL OR sqlc.narg('query')::text = ''
      OR EXISTS (
          SELECT 1 FROM search_recipe_ids(sqlc.narg('query')::text) found
          WHERE found.recipe_id = r.id
      )
  )
  AND (sqlc.narg('difficulty')::text IS NULL OR sqlc.narg('difficulty')::text = '' OR r.difficulty = sqlc.narg('difficulty'))
  AND (sqlc.narg('max_time')::int IS NULL OR sqlc.narg('max_time')::int = 0 OR r.cooking_time_minutes <= sqlc.narg('max_time'))
  AND (sqlc.narg('min_time')::int IS NULL OR sqlc.narg('min_time')::int = 0 OR r.cooking_time_minutes >= sqlc.narg('min_time'))
ORDER BY rf.created_at DESC;

-- name: IsRecipeFavorite :one
SELECT EXISTS (SELECT 1 FROM recipe_favorites
    WHERE user_id = $1 AND recipe_id = $2);

-- name: GetRecipeByTitle :one
SELECT id AS id, title AS title, description AS description,
       cooking_time_minutes AS cooking_time_minutes, difficulty AS difficulty,
       image_url AS image_url, created_at AS created_at,
       updated_at AS updated_at, search_vector AS search_vector,
       owner_id AS owner_id
FROM recipes WHERE LOWER(title) = LOWER($1) AND owner_id IS NULL LIMIT 1;

-- name: CreateRecipe :one
INSERT INTO recipes (title, description, cooking_time_minutes, difficulty, image_url)
VALUES ($1, $2, $3, $4, $5)
RETURNING id AS id, title AS title, description AS description,
          cooking_time_minutes AS cooking_time_minutes, difficulty AS difficulty,
          image_url AS image_url, created_at AS created_at,
          updated_at AS updated_at, search_vector AS search_vector,
          owner_id AS owner_id;

-- name: CreatePersonalRecipe :one
INSERT INTO recipes (
    title, description, cooking_time_minutes, difficulty, image_url, owner_id
) VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id AS id, title AS title, description AS description,
          cooking_time_minutes AS cooking_time_minutes, difficulty AS difficulty,
          image_url AS image_url, created_at AS created_at,
          updated_at AS updated_at, search_vector AS search_vector,
          owner_id AS owner_id;

-- name: GetIngredientByKey :one
SELECT * FROM ingredients
WHERE ingredient_name_key(name) = $1
ORDER BY name ASC, id ASC
LIMIT 1;

-- name: SavePersonalRecipePhoto :exec
INSERT INTO personal_recipe_photos (recipe_id, jpeg)
VALUES ($1, $2)
ON CONFLICT (recipe_id) DO UPDATE SET jpeg = EXCLUDED.jpeg;

-- name: GetPersonalRecipePhoto :one
SELECT photo.jpeg
FROM personal_recipe_photos photo
JOIN recipes recipe ON recipe.id = photo.recipe_id
WHERE recipe.id = sqlc.arg('recipe_id')::int
  AND recipe.owner_id = sqlc.arg('owner_id')::uuid;

-- name: GetRecipeSteps :many
SELECT step_number AS step_number, instruction AS instruction
FROM recipe_steps
WHERE recipe_id = $1
ORDER BY step_number ASC;


-- name: GetRecipeStepsForRecipeIDs :many
SELECT recipe_id AS recipe_id, step_number AS step_number, instruction AS instruction
FROM recipe_steps
WHERE recipe_id = ANY(sqlc.arg('recipe_ids')::int[])
ORDER BY recipe_id ASC, step_number ASC;

-- name: AddRecipeStep :exec
INSERT INTO recipe_steps (recipe_id, step_number, instruction)
VALUES ($1, $2, $3)
ON CONFLICT (recipe_id, step_number) DO UPDATE SET
    instruction = EXCLUDED.instruction;

-- name: DeleteRecipeSteps :exec
DELETE FROM recipe_steps WHERE recipe_id = $1;

-- name: UpdateRecipeImage :exec
UPDATE recipes
SET image_url = $2, updated_at = NOW()
WHERE id = $1;
