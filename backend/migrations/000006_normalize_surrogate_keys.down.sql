ALTER TABLE recipe_favorites
    DROP CONSTRAINT uq_recipe_favorite,
    DROP CONSTRAINT recipe_favorites_pkey,
    DROP COLUMN id,
    ADD CONSTRAINT recipe_favorites_pkey PRIMARY KEY (user_id, recipe_id);

ALTER TABLE user_pantry_ingredients
    DROP CONSTRAINT uq_user_pantry_ingredient,
    DROP CONSTRAINT user_pantry_ingredients_pkey,
    DROP COLUMN id,
    ADD CONSTRAINT user_pantry_ingredients_pkey PRIMARY KEY (user_id, ingredient_id);

ALTER TABLE user_excluded_ingredients
    DROP CONSTRAINT uq_user_excluded_ingredient,
    DROP CONSTRAINT user_excluded_ingredients_pkey,
    DROP COLUMN id,
    ADD CONSTRAINT user_excluded_ingredients_pkey PRIMARY KEY (user_id, ingredient_id);
