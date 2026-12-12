ALTER TABLE recipes
    ADD COLUMN owner_id UUID REFERENCES users(id) ON DELETE CASCADE;

CREATE INDEX idx_recipes_owner_id_id
    ON recipes (owner_id, id DESC)
    WHERE owner_id IS NOT NULL;

CREATE TABLE personal_recipe_photos (
    recipe_id INT PRIMARY KEY REFERENCES recipes(id) ON DELETE CASCADE,
    jpeg BYTEA NOT NULL
);

CREATE FUNCTION normalize_recipe_search_text(input_text TEXT)
RETURNS TEXT
LANGUAGE SQL IMMUTABLE STRICT
AS $$
    SELECT trim(regexp_replace(lower(translate(input_text, 'Ёё', 'Ее')), '[[:space:]]+', ' ', 'g'))
$$;

CREATE FUNCTION search_recipe_ids(input_query TEXT)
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
               normalize_recipe_search_text(COALESCE(string_agg(COALESCE(i.name, ''), ' '), '')) AS ingredients
        FROM recipes r
        LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.id
        LEFT JOIN ingredients i ON i.id = ri.ingredient_id
        GROUP BY r.id
    )
    SELECT text.id
    FROM recipe_text text
    CROSS JOIN query_text query
    WHERE query.normalized <> ''
      AND (
          position(query.normalized IN text.title) > 0
          OR position(query.normalized IN text.description) > 0
          OR position(query.normalized IN text.ingredients) > 0
          OR (
              numnode(query.terms) > 0
              AND to_tsvector('russian', concat_ws(' ', text.title, text.description, text.ingredients)) @@ query.terms
          )
      )
$$;
