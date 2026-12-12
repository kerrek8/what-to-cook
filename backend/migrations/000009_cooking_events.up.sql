CREATE TABLE cooking_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id UUID NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL,
    recipe_key INT NOT NULL,
    recipe_id INT REFERENCES recipes(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    CONSTRAINT uq_cooking_events_user_client UNIQUE (user_id, client_id)
);

CREATE INDEX idx_cooking_events_user_completed_id
    ON cooking_events (user_id, completed_at DESC, id DESC);

CREATE TABLE cooking_event_ingredients (
    event_id UUID NOT NULL REFERENCES cooking_events(id) ON DELETE CASCADE,
    ingredient_key TEXT NOT NULL,
    name VARCHAR(150) NOT NULL,
    PRIMARY KEY (event_id, ingredient_key)
);
