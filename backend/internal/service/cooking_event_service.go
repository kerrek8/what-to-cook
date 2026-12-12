package service

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/store"
)

var (
	ErrCookingRecipeNotFound = errors.New("recipe not found")
	ErrCookingEventConflict  = errors.New("cooking event client id conflicts with existing event")
	ErrInvalidCookingCursor  = errors.New("invalid cooking history cursor")
)

type CookingEventService interface {
	Create(ctx context.Context, userID uuid.UUID, request dto.CreateCookingEventRequest) (uuid.UUID, bool, error)
	List(ctx context.Context, userID uuid.UUID, limit int32, cursor string) (dto.CookingHistoryResponse, error)
	Summary(ctx context.Context, userID uuid.UUID) (dto.CookingSummaryResponse, error)
}

type cookingEventService struct {
	store store.Querier
	runTx RunTx
}

func NewCookingEventService(queries store.Querier, runTx RunTx) CookingEventService {
	return &cookingEventService{store: queries, runTx: runTx}
}

func (s *cookingEventService) Create(
	ctx context.Context,
	userID uuid.UUID,
	request dto.CreateCookingEventRequest,
) (uuid.UUID, bool, error) {
	var eventID uuid.UUID
	created := false
	operation := func(queries store.Querier) error {
		user := pgtype.UUID{Bytes: userID, Valid: true}
		client := pgtype.UUID{Bytes: request.ClientID, Valid: true}
		completedAt := pgtype.Timestamptz{Time: request.CompletedAt.UTC(), Valid: true}

		if existing, err := queries.GetCookingEventByClientID(ctx, store.GetCookingEventByClientIDParams{
			UserID: user, ClientID: client,
		}); err == nil {
			if existing.RecipeKey != request.RecipeID || !existing.CompletedAt.Time.Equal(completedAt.Time) {
				return ErrCookingEventConflict
			}
			eventID = uuid.UUID(existing.ID.Bytes)
			return nil
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}

		recipe, err := queries.GetVisibleRecipeByID(ctx, store.GetVisibleRecipeByIDParams{
			ID: request.RecipeID, UserID: user,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrCookingRecipeNotFound
		}
		if err != nil {
			return err
		}

		insertedID, err := queries.CreateCookingEvent(ctx, store.CreateCookingEventParams{
			UserID: user, ClientID: client, CompletedAt: completedAt,
			RecipeKey: request.RecipeID, RecipeID: request.RecipeID, Title: recipe.Title,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			existing, readErr := queries.GetCookingEventByClientID(ctx, store.GetCookingEventByClientIDParams{
				UserID: user, ClientID: client,
			})
			if readErr != nil {
				return readErr
			}
			if existing.RecipeKey != request.RecipeID || !existing.CompletedAt.Time.Equal(completedAt.Time) {
				return ErrCookingEventConflict
			}
			eventID = uuid.UUID(existing.ID.Bytes)
			return nil
		}
		if err != nil {
			return err
		}
		eventID = uuid.UUID(insertedID.Bytes)
		created = true

		ingredients, err := queries.GetRecipeIngredients(ctx, request.RecipeID)
		if err != nil {
			return err
		}
		seen := make(map[string]struct{}, len(ingredients))
		for _, ingredient := range ingredients {
			key := ingredient.IngredientKey
			if key == "" {
				key = ingredientKeyString(ingredientKeyFromString(ingredient.IngredientName))
			}
			if key == "" {
				continue
			}
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			if err := queries.AddCookingEventIngredient(ctx, store.AddCookingEventIngredientParams{
				EventID: pgtype.UUID{Bytes: eventID, Valid: true}, IngredientKey: key, Name: ingredient.IngredientName,
			}); err != nil {
				return err
			}
		}
		return nil
	}

	if s.runTx != nil {
		if err := s.runTx(ctx, operation); err != nil {
			return uuid.Nil, false, err
		}
	} else if err := operation(s.store); err != nil {
		return uuid.Nil, false, err
	}
	return eventID, created, nil
}

func (s *cookingEventService) List(
	ctx context.Context,
	userID uuid.UUID,
	limit int32,
	cursor string,
) (dto.CookingHistoryResponse, error) {
	if limit < 1 || limit > 100 {
		return dto.CookingHistoryResponse{}, errors.New("limit must be between 1 and 100")
	}
	cursorTime, cursorID, err := decodeCookingCursor(cursor)
	if err != nil {
		return dto.CookingHistoryResponse{}, err
	}
	rows, err := s.store.ListCookingEvents(ctx, store.ListCookingEventsParams{
		UserID:     pgtype.UUID{Bytes: userID, Valid: true},
		CursorTime: cursorTime,
		CursorID:   cursorID,
		PageLimit:  limit + 1,
	})
	if err != nil {
		return dto.CookingHistoryResponse{}, err
	}
	nextCursor := (*string)(nil)
	if int32(len(rows)) > limit {
		rows = rows[:limit]
		last := rows[len(rows)-1]
		encoded := encodeCookingCursor(last.CompletedAt.Time, uuid.UUID(last.ID.Bytes))
		nextCursor = &encoded
	}
	items := make([]dto.CookingHistoryItem, len(rows))
	for index, row := range rows {
		var recipeID *int32
		if row.RecipeID.Valid {
			id := row.RecipeID.Int32
			recipeID = &id
		}
		items[index] = dto.CookingHistoryItem{
			ID: uuid.UUID(row.ID.Bytes), RecipeID: recipeID, Title: row.Title, CompletedAt: row.CompletedAt.Time,
		}
	}
	return dto.CookingHistoryResponse{Items: items, NextCursor: nextCursor}, nil
}

func (s *cookingEventService) Summary(ctx context.Context, userID uuid.UUID) (dto.CookingSummaryResponse, error) {
	pgUserID := pgtype.UUID{Bytes: userID, Valid: true}
	count, err := s.store.CountCookingEvents(ctx, pgUserID)
	if err != nil {
		return dto.CookingSummaryResponse{}, err
	}
	name, err := s.store.GetMostUsedCookingIngredient(ctx, pgUserID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return dto.CookingSummaryResponse{}, err
	}
	var mostUsed *string
	if err == nil && name != "" {
		mostUsed = &name
	}
	return dto.CookingSummaryResponse{CookedCount: count, MostUsedIngredient: mostUsed}, nil
}

func decodeCookingCursor(cursor string) (pgtype.Timestamptz, pgtype.UUID, error) {
	if cursor == "" {
		return pgtype.Timestamptz{}, pgtype.UUID{}, nil
	}
	decoded, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		return pgtype.Timestamptz{}, pgtype.UUID{}, ErrInvalidCookingCursor
	}
	parts := strings.SplitN(string(decoded), "|", 2)
	if len(parts) != 2 {
		return pgtype.Timestamptz{}, pgtype.UUID{}, ErrInvalidCookingCursor
	}
	completedAt, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return pgtype.Timestamptz{}, pgtype.UUID{}, ErrInvalidCookingCursor
	}
	id, err := uuid.Parse(parts[1])
	if err != nil {
		return pgtype.Timestamptz{}, pgtype.UUID{}, ErrInvalidCookingCursor
	}
	return pgtype.Timestamptz{Time: completedAt.UTC(), Valid: true}, pgtype.UUID{Bytes: id, Valid: true}, nil
}

func encodeCookingCursor(completedAt time.Time, id uuid.UUID) string {
	value := fmt.Sprintf("%s|%s", completedAt.UTC().Format(time.RFC3339Nano), id.String())
	return base64.RawURLEncoding.EncodeToString([]byte(value))
}
