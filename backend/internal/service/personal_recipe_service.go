package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/store"
)

const personalRecipePhotoURL = "/api/v1/recipes/%d/photo"

type RecipeValidationError struct {
	Field   string
	Message string
}

func (e *RecipeValidationError) Error() string {
	return e.Message
}

func (s *recipeService) CreatePersonal(
	ctx context.Context,
	userID uuid.UUID,
	request dto.CreatePersonalRecipeRequest,
	photo []byte,
) (*dto.RecipeResponse, error) {
	request, err := normalizePersonalRecipeRequest(request)
	if err != nil {
		return nil, err
	}

	runTx := s.runTx
	if runTx == nil {
		runTx = func(ctx context.Context, operation func(store.Querier) error) error {
			return operation(s.store)
		}
	}

	var response *dto.RecipeResponse
	err = runTx(ctx, func(txStore store.Querier) error {
		var createErr error
		response, createErr = (&recipeService{store: txStore}).createPersonalRecipe(ctx, userID, request, photo)
		return createErr
	})
	return response, err
}

func (s *recipeService) createPersonalRecipe(
	ctx context.Context,
	userID uuid.UUID,
	request dto.CreatePersonalRecipeRequest,
	photo []byte,
) (*dto.RecipeResponse, error) {
	ownerID := pgtype.UUID{Bytes: userID, Valid: true}
	description := pgtype.Text{}
	if request.Description != nil {
		description = pgtype.Text{String: *request.Description, Valid: true}
	}
	imageURL := pgtype.Text{}
	if len(photo) > 0 {
		imageURL = pgtype.Text{String: fmt.Sprintf(personalRecipePhotoURL, 0), Valid: true}
	}

	recipe, err := s.store.CreatePersonalRecipe(ctx, store.CreatePersonalRecipeParams{
		Title: request.Title, Description: description,
		CookingTimeMinutes: request.CookingTimeMinutes, Difficulty: request.Difficulty,
		ImageUrl: imageURL, OwnerID: ownerID,
	})
	if err != nil {
		return nil, err
	}
	if len(photo) > 0 {
		imageURL.String = fmt.Sprintf(personalRecipePhotoURL, recipe.ID)
		if err := s.store.UpdateRecipeImage(ctx, store.UpdateRecipeImageParams{
			ID: recipe.ID, ImageUrl: pgtype.Text{String: imageURL.String, Valid: true},
		}); err != nil {
			return nil, err
		}
		if err := s.store.SavePersonalRecipePhoto(ctx, store.SavePersonalRecipePhotoParams{
			RecipeID: recipe.ID, Jpeg: photo,
		}); err != nil {
			return nil, err
		}
		recipe.ImageUrl = imageURL
	}

	seenIDs := make(map[int32]bool, len(request.Ingredients))
	seenKeys := make(map[string]bool, len(request.Ingredients))
	for index, input := range request.Ingredients {
		key, err := s.store.GetIngredientNameKey(ctx, input.Name)
		if err != nil {
			return nil, err
		}
		if key == "" {
			return nil, &RecipeValidationError{Field: fmt.Sprintf("ingredients[%d].name", index), Message: "Укажите название ингредиента"}
		}
		if seenKeys[key] {
			return nil, &RecipeValidationError{Field: fmt.Sprintf("ingredients[%d].name", index), Message: "Такой ингредиент уже добавлен"}
		}
		seenKeys[key] = true

		ingredient, isCustom, err := s.resolvePersonalRecipeIngredient(ctx, input, key)
		if err != nil {
			return nil, withIngredientField(err, index)
		}
		if !isCustom {
			if seenIDs[ingredient.ID] {
				return nil, &RecipeValidationError{Field: fmt.Sprintf("ingredients[%d].name", index), Message: "Такой ингредиент уже добавлен"}
			}
			seenIDs[ingredient.ID] = true
		}

		amount := pgtype.Numeric{}
		if input.Amount != nil {
			if err := amount.Scan(fmt.Sprintf("%.2f", *input.Amount)); err != nil {
				return nil, err
			}
		}
		unit := pgtype.Text{}
		if input.Unit != nil {
			unit = pgtype.Text{String: *input.Unit, Valid: true}
		}
		displayText := pgtype.Text{}
		if input.DisplayText != nil {
			displayText = pgtype.Text{String: *input.DisplayText, Valid: true}
		}
		if isCustom {
			err = s.store.AddCustomRecipeIngredient(ctx, store.AddCustomRecipeIngredientParams{
				RecipeID: recipe.ID, CustomName: pgtype.Text{String: input.Name, Valid: true}, Amount: amount,
				Unit: unit, DisplayText: displayText, Criticality: input.Criticality,
			})
		} else {
			_, err = s.store.AddRecipeIngredient(ctx, store.AddRecipeIngredientParams{
				RecipeID: recipe.ID, IngredientID: pgtype.Int4{Int32: ingredient.ID, Valid: true}, Amount: amount,
				Unit: unit, DisplayText: displayText, Criticality: input.Criticality,
			})
		}
		if err != nil {
			return nil, err
		}
	}

	for index, instruction := range request.Instructions {
		if err := s.store.AddRecipeStep(ctx, store.AddRecipeStepParams{
			RecipeID: recipe.ID, StepNumber: int32(index + 1), Instruction: instruction,
		}); err != nil {
			return nil, err
		}
	}

	ingredientRows, err := s.store.GetRecipeIngredients(ctx, recipe.ID)
	if err != nil {
		return nil, err
	}
	ingredients := make([]dto.RecipeIngredientResponse, len(ingredientRows))
	for i, row := range ingredientRows {
		ingredients[i] = mapRecipeIngredientToDTO(row)
	}
	stepRows, err := s.store.GetRecipeSteps(ctx, recipe.ID)
	if err != nil {
		return nil, err
	}
	instructions := make([]string, len(stepRows))
	for i, row := range stepRows {
		instructions[i] = row.Instruction
	}
	response := mapStoreRecipeToDTO(recipe, false, ingredients, instructions)
	return &response, nil
}

func (s *recipeService) resolvePersonalRecipeIngredient(
	ctx context.Context,
	input dto.PersonalRecipeIngredient,
	key string,
) (store.Ingredient, bool, error) {
	if input.IngredientID != nil {
		ingredient, err := s.store.GetIngredientByID(ctx, *input.IngredientID)
		if errors.Is(err, pgx.ErrNoRows) {
			return store.Ingredient{}, false, &RecipeValidationError{Field: "ingredient_id", Message: "Выбранный продукт больше недоступен"}
		}
		if err != nil {
			return store.Ingredient{}, false, err
		}
		selectedKey, err := s.store.GetIngredientNameKey(ctx, ingredient.Name)
		if err != nil {
			return store.Ingredient{}, false, err
		}
		if selectedKey != key {
			return store.Ingredient{}, false, &RecipeValidationError{Field: "ingredient_id", Message: "Название не совпадает с выбранным продуктом"}
		}
		return ingredient, false, nil
	}

	ingredient, err := s.store.GetIngredientByKey(ctx, key)
	if err == nil {
		return ingredient, false, nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return store.Ingredient{}, true, nil
	}
	return store.Ingredient{}, false, err
}

func withIngredientField(err error, index int) error {
	var validationErr *RecipeValidationError
	if errors.As(err, &validationErr) {
		return &RecipeValidationError{
			Field:   fmt.Sprintf("ingredients[%d].%s", index, validationErr.Field),
			Message: validationErr.Message,
		}
	}
	return err
}

func normalizePersonalRecipeRequest(request dto.CreatePersonalRecipeRequest) (dto.CreatePersonalRecipeRequest, error) {
	request.Title = strings.TrimSpace(request.Title)
	if request.Title == "" || utf8.RuneCountInString(request.Title) > 255 {
		return request, &RecipeValidationError{Field: "title", Message: "Название должно содержать от 1 до 255 символов"}
	}
	if request.Description != nil {
		description := strings.TrimSpace(*request.Description)
		if utf8.RuneCountInString(description) > 4000 {
			return request, &RecipeValidationError{Field: "description", Message: "Описание должно быть не длиннее 4000 символов"}
		}
		if description == "" {
			request.Description = nil
		} else {
			request.Description = &description
		}
	}
	if request.CookingTimeMinutes <= 0 {
		return request, &RecipeValidationError{Field: "cooking_time_minutes", Message: "Укажите время приготовления в минутах"}
	}
	if request.Difficulty != "легко" && request.Difficulty != "средне" && request.Difficulty != "сложно" {
		return request, &RecipeValidationError{Field: "difficulty", Message: "Выберите сложность рецепта"}
	}
	if len(request.Ingredients) == 0 || len(request.Ingredients) > 100 {
		return request, &RecipeValidationError{Field: "ingredients", Message: "Добавьте от 1 до 100 ингредиентов"}
	}
	if len(request.Instructions) == 0 || len(request.Instructions) > 100 {
		return request, &RecipeValidationError{Field: "instructions", Message: "Добавьте от 1 до 100 шагов приготовления"}
	}

	seenIngredientIDs := make(map[int32]bool, len(request.Ingredients))
	for index := range request.Ingredients {
		input := &request.Ingredients[index]
		input.Name = strings.TrimSpace(input.Name)
		field := fmt.Sprintf("ingredients[%d]", index)
		if input.Name == "" || utf8.RuneCountInString(input.Name) > 150 {
			return request, &RecipeValidationError{Field: field + ".name", Message: "Название ингредиента должно содержать от 1 до 150 символов"}
		}
		if input.IngredientID != nil {
			if *input.IngredientID <= 0 || seenIngredientIDs[*input.IngredientID] {
				return request, &RecipeValidationError{Field: field + ".ingredient_id", Message: "Ингредиент указан повторно или некорректен"}
			}
			seenIngredientIDs[*input.IngredientID] = true
		}
		if input.Amount != nil && (math.IsNaN(*input.Amount) || math.IsInf(*input.Amount, 0) || *input.Amount <= 0 || *input.Amount >= 100_000_000 || math.Round(*input.Amount*100) != *input.Amount*100) {
			return request, &RecipeValidationError{Field: field + ".amount", Message: "Количество должно быть больше нуля и содержать не более двух знаков после запятой"}
		}
		if input.Unit != nil {
			unit := strings.TrimSpace(*input.Unit)
			if utf8.RuneCountInString(unit) > 20 {
				return request, &RecipeValidationError{Field: field + ".unit", Message: "Единица измерения должна быть не длиннее 20 символов"}
			}
			if unit == "" {
				input.Unit = nil
			} else {
				input.Unit = &unit
			}
		}
		if input.DisplayText != nil {
			text := strings.TrimSpace(*input.DisplayText)
			if utf8.RuneCountInString(text) > 150 {
				return request, &RecipeValidationError{Field: field + ".display_text", Message: "Текстовая мера должна быть не длиннее 150 символов"}
			}
			if text == "" {
				input.DisplayText = nil
			} else {
				input.DisplayText = &text
			}
		}
		if input.Criticality != "основной" && input.Criticality != "важный" && input.Criticality != "опциональный" {
			return request, &RecipeValidationError{Field: field + ".criticality", Message: "Выберите важность ингредиента"}
		}
	}
	for index := range request.Instructions {
		instruction := strings.TrimSpace(request.Instructions[index])
		if instruction == "" || utf8.RuneCountInString(instruction) > 2000 {
			return request, &RecipeValidationError{Field: fmt.Sprintf("instructions[%d]", index), Message: "Шаг не должен быть пустым и не может превышать 2000 символов"}
		}
		request.Instructions[index] = instruction
	}
	return request, nil
}

func (s *recipeService) GetPersonalPhoto(ctx context.Context, userID uuid.UUID, id int32) ([]byte, error) {
	photo, err := s.store.GetPersonalRecipePhoto(ctx, store.GetPersonalRecipePhotoParams{
		RecipeID: id, OwnerID: pgtype.UUID{Bytes: userID, Valid: true},
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrRecipeNotFound
	}
	return photo, err
}
