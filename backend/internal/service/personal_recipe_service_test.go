package service

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/store"
	"github.com/stretchr/testify/require"
)

type personalIngredientLookup struct {
	store.Querier
	createCalls int
}

func (q *personalIngredientLookup) GetIngredientNameKey(context.Context, string) (string, error) {
	return "custom-key", nil
}

func (q *personalIngredientLookup) GetIngredientByKey(context.Context, string) (store.Ingredient, error) {
	return store.Ingredient{}, pgx.ErrNoRows
}

func (q *personalIngredientLookup) CreateIngredient(context.Context, store.CreateIngredientParams) (store.Ingredient, error) {
	q.createCalls++
	return store.Ingredient{}, nil
}

func TestResolvePersonalRecipeIngredientKeepsUnknownNameRecipeScoped(t *testing.T) {
	queries := &personalIngredientLookup{}
	svc := &recipeService{store: queries}

	ingredient, isCustom, err := svc.resolvePersonalRecipeIngredient(
		context.Background(),
		dto.PersonalRecipeIngredient{Name: "Семейная приправа"},
		"custom-key",
	)

	require.NoError(t, err)
	require.True(t, isCustom)
	require.Zero(t, ingredient.ID)
	require.Zero(t, queries.createCalls, "unknown personal ingredients must not enter the shared catalog")
}

func TestResolvePersonalRecipeIngredientUsesCatalogIdentityWhenAvailable(t *testing.T) {
	queries := &personalIngredientLookupWithCatalog{}
	svc := &recipeService{store: queries}

	ingredient, isCustom, err := svc.resolvePersonalRecipeIngredient(
		context.Background(),
		dto.PersonalRecipeIngredient{Name: "Яйца куриные"},
		"egg-key",
	)

	require.NoError(t, err)
	require.False(t, isCustom)
	require.Equal(t, int32(7), ingredient.ID)
}

type personalIngredientLookupWithCatalog struct {
	store.Querier
}

func (*personalIngredientLookupWithCatalog) GetIngredientByKey(context.Context, string) (store.Ingredient, error) {
	return store.Ingredient{ID: 7, Name: "Яйца"}, nil
}
