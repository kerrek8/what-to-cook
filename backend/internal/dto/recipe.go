package dto

import "time"

type RecipeIngredientResponse struct {
	ID                int32    `json:"id"`
	IngredientID      int32    `json:"ingredient_id"`
	Name              string   `json:"name"`
	Category          string   `json:"category"`
	Amount            *float64 `json:"amount,omitempty"`
	Unit              *string  `json:"unit,omitempty"`
	DisplayText       *string  `json:"display_text,omitempty"`
	Criticality       string   `json:"criticality"`
	IsPantryEssential bool     `json:"is_pantry_essential"`
}

type RecipeResponse struct {
	ID                 int32                      `json:"id"`
	Title              string                     `json:"title"`
	Description        *string                    `json:"description,omitempty"`
	Instructions       []string                   `json:"instructions"`
	CookingTimeMinutes int32                      `json:"cooking_time_minutes"`
	Difficulty         string                     `json:"difficulty"`
	ImageURL           *string                    `json:"image_url,omitempty"`
	IsFavorite         bool                       `json:"is_favorite"`
	IsPersonal         bool                       `json:"is_personal"`
	Ingredients        []RecipeIngredientResponse `json:"ingredients,omitempty"`
	CreatedAt          time.Time                  `json:"created_at"`
	UpdatedAt          time.Time                  `json:"updated_at"`
}

type RecipeListResponse struct {
	Items []RecipeResponse `json:"items"`
	Total int              `json:"total"`
}

type RecipeQuery struct {
	Query      string `form:"q"`
	Difficulty string `form:"difficulty"`
	MaxTime    int32  `form:"max_time"`
	MinTime    int32  `form:"min_time"`
	Limit      int32  `form:"limit"`
	Offset     int32  `form:"offset"`
}

type RecipeMatchItem struct {
	Recipe             RecipeResponse             `json:"recipe"`
	MatchPercentage    int                        `json:"match_percentage"`
	TotalIngredients   int                        `json:"total_ingredients"`
	AvailableCount     int                        `json:"available_count"`
	PossibleCount      int                        `json:"possible_count"`
	UsedIngredients    []RecipeIngredientResponse `json:"used_ingredients"`
	MissingIngredients []RecipeIngredientResponse `json:"missing_ingredients"`
	CanCookNow         bool                       `json:"can_cook_now"`
}

type RecipeMatchResponse struct {
	Items []RecipeMatchItem `json:"items"`
	Total int               `json:"total"`
}

type CreatePersonalRecipeRequest struct {
	Title              string                     `json:"title"`
	Description        *string                    `json:"description"`
	CookingTimeMinutes int32                      `json:"cooking_time_minutes"`
	Difficulty         string                     `json:"difficulty"`
	Ingredients        []PersonalRecipeIngredient `json:"ingredients"`
	Instructions       []string                   `json:"instructions"`
}

type PersonalRecipeIngredient struct {
	Name         string   `json:"name"`
	IngredientID *int32   `json:"ingredient_id"`
	Amount       *float64 `json:"amount"`
	Unit         *string  `json:"unit"`
	DisplayText  *string  `json:"display_text"`
	Criticality  string   `json:"criticality"`
}
