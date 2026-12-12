package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/middleware"
	"github.com/kerrek8/what-to-cook/backend/internal/service"
	"github.com/kerrek8/what-to-cook/backend/internal/storage"
)

type RecipeHandler struct {
	recipeService service.RecipeService
}

func NewRecipeHandler(recipeService service.RecipeService) *RecipeHandler {
	return &RecipeHandler{
		recipeService: recipeService,
	}
}

func (h *RecipeHandler) getUserID(c *gin.Context) (uuid.UUID, error) {
	userIDStr, err := middleware.GetUserID(c)
	if err != nil {
		return uuid.Nil, err
	}
	return uuid.Parse(userIDStr)
}

func (h *RecipeHandler) getOptionalUserID(c *gin.Context) *uuid.UUID {
	userIDStr, err := middleware.GetUserID(c)
	if err == nil {
		if uid, err := uuid.Parse(userIDStr); err == nil {
			return &uid
		}
	}
	return nil
}

// @Summary List recipes
// @Tags recipes
// @Produce json
// @Param q query string false "Search by recipe title, description, or ingredients"
// @Param difficulty query string false "Filter by difficulty (легко, средне, сложно)"
// @Param max_time query int false "Maximum cooking time in minutes"
// @Param min_time query int false "Minimum cooking time in minutes"
// @Param limit query int false "Limit"
// @Param offset query int false "Offset"
// @Success 200 {object} dto.RecipeListResponse
// @Failure 400 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/recipes [get]
func (h *RecipeHandler) List(c *gin.Context) {
	var query dto.RecipeQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	userID := h.getOptionalUserID(c)
	resp, err := h.recipeService.List(c.Request.Context(), userID, query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to list recipes"})
		return
	}

	c.JSON(http.StatusOK, resp)
}

// @Summary Get recipe by ID
// @Tags recipes
// @Produce json
// @Param id path int true "Recipe ID"
// @Success 200 {object} dto.RecipeResponse
// @Failure 400 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/recipes/{id} [get]
func (h *RecipeHandler) GetByID(c *gin.Context) {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe id"})
		return
	}

	userID := h.getOptionalUserID(c)
	resp, err := h.recipeService.GetByID(c.Request.Context(), userID, int32(id))
	if err != nil {
		if errors.Is(err, service.ErrRecipeNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to get recipe"})
		return
	}

	c.JSON(http.StatusOK, resp)
}

// @Summary Match recipes against user inventory
// @Tags recipes
// @Security BearerAuth
// @Produce json
// @Param q query string false "Search by recipe title, description, or ingredients"
// @Param difficulty query string false "Difficulty filter"
// @Param max_time query int false "Maximum cooking time in minutes"
// @Param min_time query int false "Minimum cooking time in minutes"
// @Success 200 {object} dto.RecipeMatchResponse
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/recipes/match [get]
func (h *RecipeHandler) Match(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	var query dto.RecipeQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe filters"})
		return
	}
	response, err := h.recipeService.Match(c.Request.Context(), userID, query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to match recipes"})
		return
	}
	c.JSON(http.StatusOK, response)
}

// @Summary List favorite recipes
// @Tags recipes
// @Security BearerAuth
// @Produce json
// @Param q query string false "Search by recipe title, description, or ingredients"
// @Param difficulty query string false "Difficulty filter"
// @Param max_time query int false "Maximum cooking time in minutes"
// @Param min_time query int false "Minimum cooking time in minutes"
// @Success 200 {array} dto.RecipeResponse
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/recipes/favorites [get]
func (h *RecipeHandler) ListFavorites(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var query dto.RecipeQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe filters"})
		return
	}
	favorites, err := h.recipeService.ListFavorites(c.Request.Context(), userID, query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to list favorite recipes"})
		return
	}
	c.JSON(http.StatusOK, favorites)
}

// @Summary List personal recipes
// @Tags recipes
// @Security BearerAuth
// @Produce json
// @Param q query string false "Search by recipe title, description, or ingredients"
// @Param difficulty query string false "Difficulty filter"
// @Param max_time query int false "Maximum cooking time in minutes"
// @Param min_time query int false "Minimum cooking time in minutes"
// @Param limit query int false "Page size"
// @Param offset query int false "Page offset"
// @Success 200 {object} dto.RecipeListResponse
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/recipes/mine [get]
func (h *RecipeHandler) ListMine(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	var query dto.RecipeQuery
	if err := c.ShouldBindQuery(&query); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe filters"})
		return
	}
	response, err := h.recipeService.ListMine(c.Request.Context(), userID, query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to list personal recipes"})
		return
	}
	c.JSON(http.StatusOK, response)
}

// @Summary Create a personal recipe
// @Tags recipes
// @Security BearerAuth
// @Accept multipart/form-data
// @Produce json
// @Param recipe formData string true "Recipe JSON"
// @Param photo formData file false "Optional JPEG, PNG, or WebP image"
// @Success 201 {object} dto.RecipeResponse
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 413 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/recipes [post]
func (h *RecipeHandler) CreatePersonal(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 7<<20)
	if err := c.Request.ParseMultipartForm(1 << 20); err != nil {
		if isRequestBodyTooLarge(err) {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Размер запроса не должен превышать 7 МБ"})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ожидается multipart-форма с полем recipe"})
		return
	}
	if c.Request.MultipartForm != nil {
		defer c.Request.MultipartForm.RemoveAll()
		if len(c.Request.MultipartForm.File["photo"]) > 1 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Можно прикрепить только одно фото", "field": "photo"})
			return
		}
	}

	var request dto.CreatePersonalRecipeRequest
	decoder := json.NewDecoder(strings.NewReader(c.Request.FormValue("recipe")))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Проверьте данные рецепта", "field": "recipe"})
		return
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Проверьте данные рецепта", "field": "recipe"})
		return
	}

	var optimizedPhoto []byte
	file, _, fileErr := c.Request.FormFile("photo")
	if fileErr == nil {
		raw, readErr := io.ReadAll(io.LimitReader(file, (5<<20)+1))
		_ = file.Close()
		if readErr != nil {
			if isRequestBodyTooLarge(readErr) {
				c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Размер фото не должен превышать 5 МБ", "field": "photo"})
				return
			}
			c.JSON(http.StatusBadRequest, gin.H{"error": "Не удалось прочитать фото", "field": "photo"})
			return
		}
		if len(raw) > 5<<20 {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Размер фото не должен превышать 5 МБ", "field": "photo"})
			return
		}
		optimizedPhoto, err = storage.OptimizePersonalRecipeImage(raw)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Фото должно быть корректным JPEG, PNG или WebP до 24 млн пикселей", "field": "photo"})
			return
		}
	} else if !errors.Is(fileErr, http.ErrMissingFile) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Не удалось прочитать фото", "field": "photo"})
		return
	}

	response, err := h.recipeService.CreatePersonal(c.Request.Context(), userID, request, optimizedPhoto)
	if err != nil {
		var validationErr *service.RecipeValidationError
		if errors.As(err, &validationErr) {
			c.JSON(http.StatusBadRequest, gin.H{"error": validationErr.Message, "field": validationErr.Field})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось сохранить рецепт"})
		return
	}
	c.JSON(http.StatusCreated, response)
}

// @Summary Get a private recipe photo
// @Tags recipes
// @Security BearerAuth
// @Produce image/jpeg
// @Param id path int true "Recipe ID"
// @Success 200 {file} file
// @Failure 401 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/recipes/{id}/photo [get]
func (h *RecipeHandler) GetPersonalPhoto(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe id"})
		return
	}
	photo, err := h.recipeService.GetPersonalPhoto(c.Request.Context(), userID, int32(id))
	if err != nil {
		if errors.Is(err, service.ErrRecipeNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "recipe photo not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load recipe photo"})
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.Data(http.StatusOK, "image/jpeg", photo)
}

func isRequestBodyTooLarge(err error) bool {
	var maxBytesError *http.MaxBytesError
	return errors.As(err, &maxBytesError)
}

// @Summary Add recipe to favorites
// @Tags recipes
// @Security BearerAuth
// @Produce json
// @Param id path int true "Recipe ID"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /api/v1/recipes/{id}/favorite [post]
func (h *RecipeHandler) AddFavorite(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe id"})
		return
	}

	if err := h.recipeService.SetFavorite(c.Request.Context(), userID, int32(id), true); err != nil {
		if errors.Is(err, service.ErrRecipeNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to add favorite"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "added"})
}

// @Summary Remove recipe from favorites
// @Tags recipes
// @Security BearerAuth
// @Produce json
// @Param id path int true "Recipe ID"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /api/v1/recipes/{id}/favorite [delete]
func (h *RecipeHandler) RemoveFavorite(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	id, err := strconv.Atoi(c.Param("id"))
	if err != nil || id <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid recipe id"})
		return
	}

	if err := h.recipeService.SetFavorite(c.Request.Context(), userID, int32(id), false); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to remove favorite"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "removed"})
}
