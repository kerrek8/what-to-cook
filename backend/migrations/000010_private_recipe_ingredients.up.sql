ALTER TABLE recipe_ingredients
    ADD COLUMN custom_name TEXT,
    ALTER COLUMN ingredient_id DROP NOT NULL;

ALTER TABLE recipe_ingredients
    ADD CONSTRAINT recipe_ingredients_ingredient_or_custom_check CHECK (
        (ingredient_id IS NOT NULL AND custom_name IS NULL)
        OR (ingredient_id IS NULL AND custom_name IS NOT NULL AND btrim(custom_name) <> '')
    );

CREATE OR REPLACE FUNCTION search_recipe_ids(input_query TEXT)
RETURNS TABLE(recipe_id INT)
LANGUAGE SQL STABLE STRICT
AS $$
    WITH query_text AS (
        SELECT normalize_recipe_search_text(input_query) AS normalized,
               plainto_tsquery('russian', normalize_recipe_search_text(input_query)) AS terms
    ), recipe_text AS (
        SELECT r.id,
               normalize_recipe_search_text(r.title) AS title,
               normalize_recipe_search_text(COALESCE(r.description, '')) AS description,
               normalize_recipe_search_text(COALESCE(string_agg(COALESCE(ri.custom_name, i.name, ''), ' '), '')) AS ingredients
        FROM recipes r
        LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.id
        LEFT JOIN ingredients i ON i.id = ri.ingredient_id
        GROUP BY r.id
    )
    SELECT recipe_text.id
    FROM recipe_text
    CROSS JOIN query_text
    WHERE query_text.normalized <> ''
      AND (
          position(query_text.normalized IN recipe_text.title) > 0
          OR position(query_text.normalized IN recipe_text.description) > 0
          OR position(query_text.normalized IN recipe_text.ingredients) > 0
          OR (
              numnode(query_text.terms) > 0
              AND to_tsvector('russian', concat_ws(' ', recipe_text.title, recipe_text.description, recipe_text.ingredients)) @@ query_text.terms
          )
      )
$$;
