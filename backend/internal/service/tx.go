package service

import (
	"context"

	"github.com/kerrek8/what-to-cook/backend/internal/store"
)

type RunTx func(context.Context, func(store.Querier) error) error
