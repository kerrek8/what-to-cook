-- Replace composite primary keys in association tables with single surrogate keys.
-- Keep unique constraints to preserve relationship uniqueness.

ALTER TABLE user_excluded_ingredients
    ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE user_excluded_ingredients
    DROP CONSTRAINT user_excluded_ingredients_pkey,
    ADD CONSTRAINT user_excluded_ingredients_pkey PRIMARY KEY (id),
    ADD CONSTRAINT uq_user_excluded_ingredient UNIQUE (user_id, ingredient_id);

ALTER TABLE user_pantry_ingredients
    ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE user_pantry_ingredients
    DROP CONSTRAINT user_pantry_ingredients_pkey,
    ADD CONSTRAINT user_pantry_ingredients_pkey PRIMARY KEY (id),
    ADD CONSTRAINT uq_user_pantry_ingredient UNIQUE (user_id, ingredient_id);

ALTER TABLE recipe_favorites
    ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE recipe_favorites
    DROP CONSTRAINT recipe_favorites_pkey,
    ADD CONSTRAINT recipe_favorites_pkey PRIMARY KEY (id),
    ADD CONSTRAINT uq_recipe_favorite UNIQUE (user_id, recipe_id);
