package dto

import (
	"time"

	"github.com/google/uuid"
)

type CreateCookingEventRequest struct {
	ClientID    uuid.UUID `json:"client_id" binding:"required"`
	RecipeID    int32     `json:"recipe_id" binding:"required,gt=0"`
	CompletedAt time.Time `json:"completed_at" binding:"required"`
}

type CookingEventReceipt struct {
	ID uuid.UUID `json:"id"`
}

type CookingHistoryItem struct {
	ID          uuid.UUID `json:"id"`
	RecipeID    *int32    `json:"recipe_id"`
	Title       string    `json:"title"`
	CompletedAt time.Time `json:"completed_at"`
}

type CookingHistoryResponse struct {
	Items      []CookingHistoryItem `json:"items"`
	NextCursor *string              `json:"next_cursor"`
}

type CookingSummaryResponse struct {
	CookedCount        int64   `json:"cooked_count"`
	MostUsedIngredient *string `json:"most_used_ingredient"`
}
