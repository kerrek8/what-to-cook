DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM recipes WHERE owner_id IS NOT NULL) THEN
        RAISE EXCEPTION 'cannot roll back personal recipes while private recipes exist';
    END IF;
END
$$;

DROP FUNCTION search_recipe_ids(TEXT);
DROP FUNCTION normalize_recipe_search_text(TEXT);
DROP TABLE personal_recipe_photos;
DROP INDEX idx_recipes_owner_id_id;
ALTER TABLE recipes DROP COLUMN owner_id;
