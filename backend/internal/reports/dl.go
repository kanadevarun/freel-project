package reports

import (
	"context"

	"github.com/freel/backend/internal/reports/spec"
	"github.com/jmoiron/sqlx"
)

type Datalayer interface {
	GetMetrics(ctx context.Context, orgID int32) (*spec.GetMetricsResponse, error)
}

type dataLayer struct {
	db *sqlx.DB
}

func NewDataLayer(db *sqlx.DB) Datalayer {
	return &dataLayer{db: db}
}

func (d *dataLayer) GetMetrics(ctx context.Context, orgID int32) (*spec.GetMetricsResponse, error) {
	// Real figures for the last 90 days (this used to return fixed numbers).
	return realMetrics(ctx, NewRepository(d.db), int64(orgID))
}
