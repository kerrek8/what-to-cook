package service

import (
	"context"
	"errors"
	"sort"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/store"
)

var (
	ErrRecipeNotFound = errors.New("recipe not found")
)

type RecipeService interface {
	List(ctx context.Context, userID *uuid.UUID, q dto.RecipeQuery) (dto.RecipeListResponse, error)
	ListMine(ctx context.Context, userID uuid.UUID, q dto.RecipeQuery) (dto.RecipeListResponse, error)
	ListFavorites(ctx context.Context, userID uuid.UUID, q dto.RecipeQuery) ([]dto.RecipeResponse, error)
	CreatePersonal(ctx context.Context, userID uuid.UUID, req dto.CreatePersonalRecipeRequest, photo []byte) (*dto.RecipeResponse, error)
	GetPersonalPhoto(ctx context.Context, userID uuid.UUID, id int32) ([]byte, error)
	GetByID(ctx context.Context, userID *uuid.UUID, id int32) (*dto.RecipeResponse, error)
	Match(ctx context.Context, userID uuid.UUID, q dto.RecipeQuery) (dto.RecipeMatchResponse, error)
	SetFavorite(ctx context.Context, userID uuid.UUID, recipeID int32, isFav bool) error
}

type recipeService struct {
	store store.Querier
	runTx RunTx
}

func NewRecipeService(st store.Querier, transactionRunners ...RunTx) RecipeService {
	var runTx RunTx
	if len(transactionRunners) > 0 {
		runTx = transactionRunners[0]
	}
	return &recipeService{store: st, runTx: runTx}
}

func (s *recipeService) List(ctx context.Context, userID *uuid.UUID, q dto.RecipeQuery) (dto.RecipeListResponse, error) {
	limit, offset := recipePageBounds(q)
	queryText, diffText, maxTime, minTime := recipeFilterParams(q)

	recipes, err := s.store.ListRecipes(ctx, store.ListRecipesParams{
		Query: queryText, Difficulty: diffText, MaxTime: maxTime, MinTime: minTime,
		LimitVal: limit, OffsetVal: offset,
	})
	if err != nil {
		return dto.RecipeListResponse{}, err
	}
	total, err := s.store.CountRecipes(ctx, store.CountRecipesParams{
		Query: queryText, Difficulty: diffText, MaxTime: maxTime, MinTime: minTime,
	})
	if err != nil {
		return dto.RecipeListResponse{}, err
	}

	favMap := make(map[int32]bool)
	if userID != nil {
		favIDs, _ := s.store.ListUserFavoriteRecipeIDs(ctx, pgtype.UUID{Bytes: *userID, Valid: true})
		for _, favoriteID := range favIDs {
			favMap[favoriteID] = true
		}
	}

	recipeIDs := recipeIDs(recipes)
	stepsMap, err := s.loadStepsMap(ctx, recipeIDs)
	if err != nil {
		return dto.RecipeListResponse{}, err
	}
	responses := make([]dto.RecipeResponse, len(recipes))
	for i, recipe := range recipes {
		responses[i] = mapStoreRecipeToDTO(recipe, favMap[recipe.ID], nil, stepsMap[recipe.ID])
	}
	return dto.RecipeListResponse{Items: responses, Total: int(total)}, nil
}

func (s *recipeService) ListFavorites(
	ctx context.Context,
	userID uuid.UUID,
	q dto.RecipeQuery,
) ([]dto.RecipeResponse, error) {
	queryText, diffText, maxTime, minTime := recipeFilterParams(q)
	userIDParam := pgtype.UUID{Bytes: userID, Valid: true}
	favorites, err := s.store.ListFavoriteRecipes(ctx, store.ListFavoriteRecipesParams{
		UserID: userIDParam, Query: queryText, Difficulty: diffText,
		MaxTime: maxTime, MinTime: minTime,
	})
	if err != nil {
		return nil, err
	}

	ids := recipeIDs(favorites)
	ingredientRows, err := s.store.GetRecipeIngredientsForRecipeIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	ingredientsByRecipe := make(map[int32][]dto.RecipeIngredientResponse, len(favorites))
	for _, row := range ingredientRows {
		ingredientsByRecipe[row.RecipeID] = append(
			ingredientsByRecipe[row.RecipeID],
			mapRecipeIngredientsForIDsToDTO(row),
		)
	}
	stepsMap, err := s.loadStepsMap(ctx, ids)
	if err != nil {
		return nil, err
	}

	result := make([]dto.RecipeResponse, len(favorites))
	for i, recipe := range favorites {
		result[i] = mapStoreRecipeToDTO(
			recipe,
			true,
			ingredientsByRecipe[recipe.ID],
			stepsMap[recipe.ID],
		)
	}
	return result, nil
}

func (s *recipeService) ListMine(
	ctx context.Context,
	userID uuid.UUID,
	q dto.RecipeQuery,
) (dto.RecipeListResponse, error) {
	limit, offset := recipePageBounds(q)
	queryText, diffText, maxTime, minTime := recipeFilterParams(q)
	ownerID := pgtype.UUID{Bytes: userID, Valid: true}

	recipes, err := s.store.ListMyRecipes(ctx, store.ListMyRecipesParams{
		OwnerID: ownerID, Query: queryText, Difficulty: diffText,
		MaxTime: maxTime, MinTime: minTime, LimitVal: limit, OffsetVal: offset,
	})
	if err != nil {
		return dto.RecipeListResponse{}, err
	}
	total, err := s.store.CountMyRecipes(ctx, store.CountMyRecipesParams{
		OwnerID: ownerID, Query: queryText, Difficulty: diffText,
		MaxTime: maxTime, MinTime: minTime,
	})
	if err != nil {
		return dto.RecipeListResponse{}, err
	}

	favoriteIDs, _ := s.store.ListUserFavoriteRecipeIDs(ctx, ownerID)
	favoriteSet := make(map[int32]bool, len(favoriteIDs))
	for _, id := range favoriteIDs {
		favoriteSet[id] = true
	}
	ids := recipeIDs(recipes)
	stepsMap, err := s.loadStepsMap(ctx, ids)
	if err != nil {
		return dto.RecipeListResponse{}, err
	}
	result := make([]dto.RecipeResponse, len(recipes))
	for i, recipe := range recipes {
		result[i] = mapStoreRecipeToDTO(recipe, favoriteSet[recipe.ID], nil, stepsMap[recipe.ID])
	}
	return dto.RecipeListResponse{Items: result, Total: int(total)}, nil
}

func (s *recipeService) GetByID(ctx context.Context, userID *uuid.UUID, id int32) (*dto.RecipeResponse, error) {
	userIDParam := pgtype.UUID{}
	if userID != nil {
		userIDParam = pgtype.UUID{Bytes: *userID, Valid: true}
	}
	recipe, err := s.store.GetVisibleRecipeByID(ctx, store.GetVisibleRecipeByIDParams{
		ID: id, UserID: userIDParam,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrRecipeNotFound
		}
		return nil, err
	}

	ingredients, err := s.store.GetRecipeIngredients(ctx, id)
	if err != nil {
		return nil, err
	}

	isFav := false
	if userID != nil {
		isFav, _ = s.store.IsRecipeFavorite(ctx, store.IsRecipeFavoriteParams{
			UserID:   pgtype.UUID{Bytes: *userID, Valid: true},
			RecipeID: id,
		})
	}

	ingResponses := make([]dto.RecipeIngredientResponse, len(ingredients))
	for i, ing := range ingredients {
		ingResponses[i] = mapRecipeIngredientToDTO(ing)
	}

	stepsRows, err := s.store.GetRecipeSteps(ctx, id)
	if err != nil {
		return nil, err
	}
	steps := make([]string, 0, len(stepsRows))
	for _, step := range stepsRows {
		steps = append(steps, step.Instruction)
	}

	resp := mapStoreRecipeToDTO(recipe, isFav, ingResponses, steps)
	return &resp, nil
}

func (s *recipeService) Match(ctx context.Context, userID uuid.UUID, q dto.RecipeQuery) (dto.RecipeMatchResponse, error) {
	pgUserID := pgtype.UUID{Bytes: userID, Valid: true}
	user, err := s.store.GetUserByID(ctx, pgUserID)
	if err != nil {
		return dto.RecipeMatchResponse{}, err
	}

	excludedIDs, err := s.store.ListUserExcludedIngredientIDs(ctx, pgUserID)
	if err != nil {
		return dto.RecipeMatchResponse{}, err
	}
	excludedSet := make(map[int32]bool)
	for _, id := range excludedIDs {
		excludedSet[id] = true
	}

	customPantry := user.HasCustomPantry
	pantrySet := make(map[int32]bool)
	if customPantry {
		pantryIDs, err := s.store.ListUserPantryIngredientIDs(ctx, pgUserID)
		if err != nil {
			return dto.RecipeMatchResponse{}, err
		}
		for _, id := range pantryIDs {
			pantrySet[id] = true
		}
	}

	invItems, err := s.store.ListInventoryItemsByUserID(ctx, pgtype.UUID{Bytes: userID, Valid: true})
	if err != nil {
		return dto.RecipeMatchResponse{}, err
	}

	availableSet := make(map[int32]bool)
	availableNames := make(map[string]bool)
	possibleInventory := make([]ingredientCandidate, 0, len(invItems))
	for _, item := range invItems {
		if !item.InStock {
			continue
		}
		if item.IngredientID.Valid {
			availableSet[item.IngredientID.Int32] = true
		}
		key := ingredientKeyFromString(item.IngredientKey)
		if len(key) > 0 {
			availableNames[ingredientKeyString(key)] = true
		}
		if item.ID.Valid && item.IngredientName != "" {
			possibleInventory = append(possibleInventory, ingredientCandidate{
				id:       uuid.UUID(item.ID.Bytes).String(),
				name:     item.IngredientName,
				key:      key,
				inStock:  true,
				excluded: item.IngredientID.Valid && excludedSet[item.IngredientID.Int32],
			})
		}
	}

	queryText, difficulty, maxTime, minTime := recipeFilterParams(q)
	recipes, err := s.store.ListAllRecipesForMatch(ctx, store.ListAllRecipesForMatchParams{
		UserID: pgUserID, Query: queryText, Difficulty: difficulty, MaxTime: maxTime, MinTime: minTime,
	})
	if err != nil {
		return dto.RecipeMatchResponse{}, err
	}
	ids := recipeIDs(recipes)

	allIngredients, err := s.store.GetRecipeIngredientsForRecipeIDs(ctx, ids)
	if err != nil {
		return dto.RecipeMatchResponse{}, err
	}
	recipeIngMap := make(map[int32][]store.GetRecipeIngredientsForRecipeIDsRow)
	for _, ingredient := range allIngredients {
		recipeIngMap[ingredient.RecipeID] = append(recipeIngMap[ingredient.RecipeID], ingredient)
	}

	favIDs, _ := s.store.ListUserFavoriteRecipeIDs(ctx, pgUserID)
	favMap := make(map[int32]bool)
	for _, favoriteID := range favIDs {
		favMap[favoriteID] = true
	}
	stepsMap, err := s.loadStepsMap(ctx, ids)
	if err != nil {
		return dto.RecipeMatchResponse{}, err
	}
	matchItems := make([]dto.RecipeMatchItem, 0, len(recipes))

	for _, r := range recipes {
		ings := recipeIngMap[r.ID]

		hasAllergen := false
		for _, ing := range ings {
			if excludedSet[ing.IngredientID] {
				hasAllergen = true
				break
			}
		}
		if hasAllergen {
			continue
		}

		used := make([]dto.RecipeIngredientResponse, 0)
		missing := make([]dto.RecipeIngredientResponse, 0)
		possibleCount := 0

		for _, ing := range ings {
			ingDTO := mapRecipeIngredientsForIDsToDTO(ing)
			isPantry := false
			if customPantry {
				isPantry = pantrySet[ing.IngredientID]
			} else {
				isPantry = ing.IsPantryEssential
			}

			ingredientKey := ingredientKeyFromString(ing.IngredientKey)
			if isPantry || availableSet[ing.IngredientID] || availableNames[ingredientKeyString(ingredientKey)] {
				used = append(used, ingDTO)
			} else {
				missing = append(missing, ingDTO)
				if findPossibleIngredientCandidate(ing.IngredientName, ingredientKey, possibleInventory) != nil {
					possibleCount++
				}
			}
		}

		totalIngs := len(ings)
		matchPct := 100
		if totalIngs > 0 {
			matchPct = (len(used) * 100) / totalIngs
			if (len(used)+possibleCount)*2 < totalIngs {
				continue
			}
		}

		canCook := len(missing) == 0

		recipeDTO := mapStoreRecipeToDTO(r, favMap[r.ID], allRecipeIngredientsToDTO(ings), stepsMap[r.ID])
		matchItems = append(matchItems, dto.RecipeMatchItem{
			Recipe:             recipeDTO,
			MatchPercentage:    matchPct,
			TotalIngredients:   totalIngs,
			AvailableCount:     len(used),
			PossibleCount:      possibleCount,
			UsedIngredients:    used,
			MissingIngredients: missing,
			CanCookNow:         canCook,
		})
	}

	sort.Slice(matchItems, func(i, j int) bool {
		iReady := matchItems[i].CanCookNow && matchItems[i].TotalIngredients > 0
		jReady := matchItems[j].CanCookNow && matchItems[j].TotalIngredients > 0
		if iReady != jReady {
			return iReady
		}
		if matchItems[i].MatchPercentage != matchItems[j].MatchPercentage {
			return matchItems[i].MatchPercentage > matchItems[j].MatchPercentage
		}
		iCoverage := matchItems[i].AvailableCount + matchItems[i].PossibleCount
		jCoverage := matchItems[j].AvailableCount + matchItems[j].PossibleCount
		if iCoverage != jCoverage {
			return iCoverage > jCoverage
		}
		if len(matchItems[i].MissingIngredients) != len(matchItems[j].MissingIngredients) {
			return len(matchItems[i].MissingIngredients) < len(matchItems[j].MissingIngredients)
		}
		if matchItems[i].AvailableCount != matchItems[j].AvailableCount {
			return matchItems[i].AvailableCount > matchItems[j].AvailableCount
		}
		return matchItems[i].Recipe.CookingTimeMinutes < matchItems[j].Recipe.CookingTimeMinutes
	})

	return dto.RecipeMatchResponse{
		Items: matchItems,
		Total: len(matchItems),
	}, nil
}

func (s *recipeService) SetFavorite(ctx context.Context, userID uuid.UUID, recipeID int32, isFav bool) error {
	_, err := s.store.GetVisibleRecipeByID(ctx, store.GetVisibleRecipeByIDParams{
		ID: recipeID, UserID: pgtype.UUID{Bytes: userID, Valid: true},
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrRecipeNotFound
		}
		return err
	}

	if isFav {
		return s.store.AddRecipeFavorite(ctx, store.AddRecipeFavoriteParams{
			UserID:   pgtype.UUID{Bytes: userID, Valid: true},
			RecipeID: recipeID,
		})
	}

	return s.store.RemoveRecipeFavorite(ctx, store.RemoveRecipeFavoriteParams{
		UserID:   pgtype.UUID{Bytes: userID, Valid: true},
		RecipeID: recipeID,
	})
}

func (s *recipeService) loadStepsMap(ctx context.Context, ids []int32) (map[int32][]string, error) {
	stepsMap := make(map[int32][]string, len(ids))
	if len(ids) == 0 {
		return stepsMap, nil
	}
	rows, err := s.store.GetRecipeStepsForRecipeIDs(ctx, ids)
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		stepsMap[row.RecipeID] = append(stepsMap[row.RecipeID], row.Instruction)
	}
	return stepsMap, nil
}

func recipeIDs(recipes []store.Recipe) []int32 {
	ids := make([]int32, len(recipes))
	for i, recipe := range recipes {
		ids[i] = recipe.ID
	}
	return ids
}

func recipePageBounds(query dto.RecipeQuery) (int32, int32) {
	limit := query.Limit
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset := query.Offset
	if offset < 0 {
		offset = 0
	}
	return limit, offset
}

func recipeFilterParams(query dto.RecipeQuery) (pgtype.Text, pgtype.Text, pgtype.Int4, pgtype.Int4) {
	queryText := pgtype.Text{}
	if trimmed := strings.TrimSpace(query.Query); trimmed != "" {
		queryText = pgtype.Text{String: trimmed, Valid: true}
	}
	difficulty := pgtype.Text{}
	if trimmed := strings.TrimSpace(query.Difficulty); trimmed != "" {
		difficulty = pgtype.Text{String: trimmed, Valid: true}
	}
	maxTime := pgtype.Int4{}
	if query.MaxTime > 0 {
		maxTime = pgtype.Int4{Int32: query.MaxTime, Valid: true}
	}
	minTime := pgtype.Int4{}
	if query.MinTime > 0 {
		minTime = pgtype.Int4{Int32: query.MinTime, Valid: true}
	}
	return queryText, difficulty, maxTime, minTime
}

func mapStoreRecipeToDTO(r store.Recipe, isFav bool, ings []dto.RecipeIngredientResponse, instructions []string) dto.RecipeResponse {
	var desc *string
	if r.Description.Valid {
		desc = &r.Description.String
	}

	var imgURL *string
	if r.ImageUrl.Valid {
		imgURL = &r.ImageUrl.String
	}

	if instructions == nil {
		instructions = []string{}
	}

	return dto.RecipeResponse{
		ID:                 r.ID,
		Title:              r.Title,
		Description:        desc,
		Instructions:       instructions,
		CookingTimeMinutes: r.CookingTimeMinutes,
		Difficulty:         r.Difficulty,
		ImageURL:           imgURL,
		IsFavorite:         isFav,
		IsPersonal:         r.OwnerID.Valid,
		Ingredients:        ings,
		CreatedAt:          r.CreatedAt.Time,
		UpdatedAt:          r.UpdatedAt.Time,
	}
}

func mapRecipeIngredientToDTO(ing store.GetRecipeIngredientsRow) dto.RecipeIngredientResponse {
	var unit *string
	if ing.Unit.Valid && ing.Unit.String != "" {
		unit = &ing.Unit.String
	} else if ing.IngredientDefaultUnit != "" {
		unit = &ing.IngredientDefaultUnit
	}

	var dispText *string
	if ing.DisplayText.Valid {
		dispText = &ing.DisplayText.String
	}

	return dto.RecipeIngredientResponse{
		ID:                ing.ID,
		IngredientID:      ing.IngredientID,
		Name:              ing.IngredientName,
		Category:          ing.IngredientCategory,
		Amount:            numericToFloat(ing.Amount),
		Unit:              unit,
		DisplayText:       dispText,
		Criticality:       ing.Criticality,
		IsPantryEssential: ing.IsPantryEssential,
	}
}

func mapRecipeIngredientsForIDsToDTO(ing store.GetRecipeIngredientsForRecipeIDsRow) dto.RecipeIngredientResponse {
	var unit *string
	if ing.Unit.Valid && ing.Unit.String != "" {
		unit = &ing.Unit.String
	} else if ing.IngredientDefaultUnit != "" {
		unit = &ing.IngredientDefaultUnit
	}

	var displayText *string
	if ing.DisplayText.Valid {
		displayText = &ing.DisplayText.String
	}
	return dto.RecipeIngredientResponse{
		ID: ing.ID, IngredientID: ing.IngredientID, Name: ing.IngredientName,
		Category: ing.IngredientCategory, Amount: numericToFloat(ing.Amount),
		Unit: unit, DisplayText: displayText, Criticality: ing.Criticality,
		IsPantryEssential: ing.IsPantryEssential,
	}
}

func allRecipeIngredientsToDTO(rows []store.GetRecipeIngredientsForRecipeIDsRow) []dto.RecipeIngredientResponse {
	result := make([]dto.RecipeIngredientResponse, len(rows))
	for i, row := range rows {
		result[i] = mapRecipeIngredientsForIDsToDTO(row)
	}
	return result
}
