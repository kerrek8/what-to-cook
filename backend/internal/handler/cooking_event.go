package handler

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/kerrek8/what-to-cook/backend/internal/dto"
	"github.com/kerrek8/what-to-cook/backend/internal/middleware"
	"github.com/kerrek8/what-to-cook/backend/internal/service"
)

type CookingEventHandler struct {
	cookingService service.CookingEventService
}

func NewCookingEventHandler(cookingService service.CookingEventService) *CookingEventHandler {
	return &CookingEventHandler{cookingService: cookingService}
}

func (h *CookingEventHandler) getUserID(c *gin.Context) (uuid.UUID, error) {
	userIDString, err := middleware.GetUserID(c)
	if err != nil {
		return uuid.Nil, err
	}
	return uuid.Parse(userIDString)
}

// @Summary Record a completed cooking session
// @Tags cooking-events
// @Security BearerAuth
// @Accept json
// @Produce json
// @Param request body dto.CreateCookingEventRequest true "Cooking event"
// @Success 201 {object} dto.CookingEventReceipt
// @Success 200 {object} dto.CookingEventReceipt "Idempotent replay"
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /api/v1/cooking-events [post]
func (h *CookingEventHandler) Create(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	var request dto.CreateCookingEventRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}
	id, created, err := h.cookingService.Create(c.Request.Context(), userID, request)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrCookingRecipeNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "recipe not found"})
		case errors.Is(err, service.ErrCookingEventConflict):
			c.JSON(http.StatusConflict, gin.H{"error": "client_id conflicts with an existing cooking event"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to record cooking event"})
		}
		return
	}
	status := http.StatusCreated
	if !created {
		status = http.StatusOK
	}
	c.JSON(status, dto.CookingEventReceipt{ID: id})
}

// @Summary List cooking history
// @Tags cooking-events
// @Security BearerAuth
// @Produce json
// @Param limit query int false "Page size (1-100)"
// @Param cursor query string false "Opaque page cursor"
// @Success 200 {object} dto.CookingHistoryResponse
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /api/v1/cooking-events [get]
func (h *CookingEventHandler) List(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	limit := 20
	if rawLimit := c.Query("limit"); rawLimit != "" {
		limit, err = strconv.Atoi(rawLimit)
		if err != nil || limit < 1 || limit > 100 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "limit must be between 1 and 100"})
			return
		}
	}
	response, err := h.cookingService.List(c.Request.Context(), userID, int32(limit), c.Query("cursor"))
	if errors.Is(err, service.ErrInvalidCookingCursor) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid cursor"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to list cooking history"})
		return
	}
	c.JSON(http.StatusOK, response)
}

// @Summary Get cooking statistics
// @Tags cooking-events
// @Security BearerAuth
// @Produce json
// @Success 200 {object} dto.CookingSummaryResponse
// @Failure 401 {object} map[string]string
// @Failure 500 {object} map[string]string
// @Router /api/v1/cooking-events/summary [get]
func (h *CookingEventHandler) Summary(c *gin.Context) {
	userID, err := h.getUserID(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}
	response, err := h.cookingService.Summary(c.Request.Context(), userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load cooking summary"})
		return
	}
	c.JSON(http.StatusOK, response)
}
