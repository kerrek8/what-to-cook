package service

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/store"
	"github.com/stretchr/testify/require"
)

type cookingEventQuerierFake struct {
	store.Querier
	id               uuid.UUID
	ownerID          pgtype.UUID
	clientID         pgtype.UUID
	exists           bool
	recipeID         int32
	completedAt      time.Time
	ingredientWrites int
}

func (q *cookingEventQuerierFake) GetCookingEventByClientID(_ context.Context, arg store.GetCookingEventByClientIDParams) (store.GetCookingEventByClientIDRow, error) {
	if !q.exists || arg.UserID.Bytes != q.ownerID.Bytes || arg.ClientID.Bytes != q.clientID.Bytes {
		return store.GetCookingEventByClientIDRow{}, pgx.ErrNoRows
	}
	return store.GetCookingEventByClientIDRow{
		ID: pgtype.UUID{Bytes: q.id, Valid: true}, RecipeKey: q.recipeID,
		CompletedAt: pgtype.Timestamptz{Time: q.completedAt, Valid: true},
	}, nil
}

func (*cookingEventQuerierFake) GetVisibleRecipeByID(_ context.Context, arg store.GetVisibleRecipeByIDParams) (store.Recipe, error) {
	return store.Recipe{ID: arg.ID, Title: "Суп"}, nil
}

func (q *cookingEventQuerierFake) CreateCookingEvent(_ context.Context, arg store.CreateCookingEventParams) (pgtype.UUID, error) {
	q.id = uuid.New()
	q.ownerID = arg.UserID
	q.clientID = arg.ClientID
	q.exists = true
	q.recipeID = arg.RecipeID
	q.completedAt = arg.CompletedAt.Time
	return pgtype.UUID{Bytes: q.id, Valid: true}, nil
}

func (*cookingEventQuerierFake) GetRecipeIngredients(context.Context, int32) ([]store.GetRecipeIngredientsRow, error) {
	return []store.GetRecipeIngredientsRow{{IngredientName: "Яйца", IngredientKey: "яйц"}}, nil
}

func (q *cookingEventQuerierFake) AddCookingEventIngredient(context.Context, store.AddCookingEventIngredientParams) error {
	q.ingredientWrites++
	return nil
}

func TestCookingEventCreateIsIdempotentForSameOwnerAndClientID(t *testing.T) {
	queries := &cookingEventQuerierFake{}
	svc := NewCookingEventService(queries, nil)
	clientID := uuid.New()
	completedAt := time.Date(2026, 3, 10, 12, 30, 0, 0, time.FixedZone("UTC+3", 3*60*60))
	request := dto.CreateCookingEventRequest{
		ClientID: clientID, RecipeID: 12, CompletedAt: completedAt,
	}
	ownerID := uuid.New()

	firstID, created, err := svc.Create(context.Background(), ownerID, request)
	require.NoError(t, err)
	require.True(t, created)
	require.NotEqual(t, uuid.Nil, firstID)
	require.Equal(t, 1, queries.ingredientWrites)

	replayID, created, err := svc.Create(context.Background(), ownerID, request)
	require.NoError(t, err)
	require.False(t, created)
	require.Equal(t, firstID, replayID)
	require.Equal(t, 1, queries.ingredientWrites, "replayed requests must not duplicate ingredient snapshots")

	conflictingRequest := request
	conflictingRequest.RecipeID = 13
	_, _, err = svc.Create(context.Background(), ownerID, conflictingRequest)
	require.ErrorIs(t, err, ErrCookingEventConflict)
}
