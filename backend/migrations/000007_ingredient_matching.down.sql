DROP INDEX idx_ingredients_name_key;
DROP INDEX idx_ingredients_search_vector;
DROP FUNCTION ingredient_name_typo_match(TEXT, TEXT);
DROP FUNCTION ingredient_damerau_one(TEXT, TEXT);
DROP FUNCTION ingredient_name_key(TEXT);
UPDATE ingredients
SET category = 'Молочные продукты'
WHERE lower(trim(name)) IN ('яйца', 'яйца куриные')
  AND category = 'Яйца';

ALTER TABLE inventory_items
    DROP COLUMN category_override;
