ALTER TABLE inventory_items
    ADD COLUMN category_override VARCHAR(50);

UPDATE ingredients
SET category = 'Яйца'
WHERE lower(trim(name)) IN ('яйца', 'яйца куриные')
  AND category <> 'Яйца';

CREATE FUNCTION ingredient_name_key(input_name TEXT)
RETURNS TEXT
LANGUAGE SQL IMMUTABLE STRICT
AS $$
    WITH tokens AS (
        SELECT token
        FROM regexp_split_to_table(
            lower(translate(input_name, 'Ёё', 'Ее')),
            '[^[:alnum:]]+'
        ) AS split(token)
        WHERE token <> ''
    ),
    stems AS (
        SELECT COALESCE((ts_lexize('russian_stem', token))[1], token) AS stem
        FROM tokens
    )
    SELECT COALESCE(string_agg(stem, chr(31) ORDER BY stem), '')
    FROM stems
$$;

CREATE FUNCTION ingredient_damerau_one(left_word TEXT, right_word TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE STRICT
AS $$
DECLARE
    left_len INT := char_length(left_word);
    right_len INT := char_length(right_word);
    left_pos INT := 1;
    right_pos INT := 1;
    edits INT := 0;
BEGIN
    IF left_word = right_word OR abs(left_len - right_len) > 1 THEN
        RETURN FALSE;
    END IF;

    WHILE left_pos <= left_len AND right_pos <= right_len LOOP
        IF substr(left_word, left_pos, 1) = substr(right_word, right_pos, 1) THEN
            left_pos := left_pos + 1;
            right_pos := right_pos + 1;
            CONTINUE;
        END IF;

        edits := edits + 1;
        IF edits > 1 THEN
            RETURN FALSE;
        END IF;

        IF left_len = right_len
           AND left_pos < left_len
           AND right_pos < right_len
           AND substr(left_word, left_pos, 1) = substr(right_word, right_pos + 1, 1)
           AND substr(left_word, left_pos + 1, 1) = substr(right_word, right_pos, 1) THEN
            left_pos := left_pos + 2;
            right_pos := right_pos + 2;
        ELSIF left_len > right_len THEN
            left_pos := left_pos + 1;
        ELSIF right_len > left_len THEN
            right_pos := right_pos + 1;
        ELSE
            left_pos := left_pos + 1;
            right_pos := right_pos + 1;
        END IF;
    END LOOP;

    RETURN edits + CASE WHEN left_pos <= left_len OR right_pos <= right_len THEN 1 ELSE 0 END = 1;
END
$$;

CREATE FUNCTION ingredient_name_typo_match(left_name TEXT, right_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE STRICT
AS $$
DECLARE
    left_tokens TEXT[];
    right_tokens TEXT[];
    unmatched_left TEXT;
    unmatched_right TEXT;
    right_pos INT;
    token_pos INT;
BEGIN
    left_tokens := ARRAY(
        SELECT token
        FROM regexp_split_to_table(
            lower(translate(left_name, 'Ёё', 'Ее')),
            '[^[:alnum:]]+'
        ) AS split(token)
        WHERE token <> ''
        ORDER BY token
    );
    right_tokens := ARRAY(
        SELECT token
        FROM regexp_split_to_table(
            lower(translate(right_name, 'Ёё', 'Ее')),
            '[^[:alnum:]]+'
        ) AS split(token)
        WHERE token <> ''
        ORDER BY token
    );

    IF cardinality(left_tokens) = 0 OR cardinality(left_tokens) <> cardinality(right_tokens) THEN
        RETURN FALSE;
    END IF;

    FOR token_pos IN 1..cardinality(left_tokens) LOOP
        right_pos := array_position(right_tokens, left_tokens[token_pos]);
        IF right_pos IS NULL THEN
            IF unmatched_left IS NOT NULL THEN
                RETURN FALSE;
            END IF;
            unmatched_left := left_tokens[token_pos];
        ELSE
            right_tokens[right_pos] := NULL;
        END IF;
    END LOOP;

    SELECT token INTO unmatched_right
    FROM unnest(right_tokens) AS right_token(token)
    WHERE token IS NOT NULL
    LIMIT 1;

    IF unmatched_left IS NULL
       OR unmatched_right IS NULL
       OR unmatched_left ~ '^[0-9]+$'
       OR unmatched_right ~ '^[0-9]+$'
       OR unmatched_left IN ('без', 'не', 'ни', 'нет')
       OR unmatched_right IN ('без', 'не', 'ни', 'нет')
       OR char_length(unmatched_left) < 4
       OR char_length(unmatched_right) < 4 THEN
        RETURN FALSE;
    END IF;

    RETURN ingredient_damerau_one(unmatched_left, unmatched_right);
END
$$;

CREATE INDEX idx_ingredients_name_key ON ingredients (ingredient_name_key(name));


CREATE INDEX idx_ingredients_search_vector
    ON ingredients USING GIN (to_tsvector('russian', name));
