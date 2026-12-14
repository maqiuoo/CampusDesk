package exports

import (
	"context"
	"errors"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/maqiuoo/CampusDesk/backend/internal/store"
)

var (
	ErrForbidden = errors.New("forbidden")
	ErrConflict  = errors.New("idempotency_conflict")
	ErrLimit     = errors.New("daily_limit")
	ErrYear      = errors.New("no_budget")
	ErrPending   = errors.New("not_ready")
	ErrMissing   = errors.New("not_found")
)

type Job struct {
	ID        string    `json:"id"`
	Year      int32     `json:"year"`
	Status    string    `json:"status"`
	Rows      int32     `json:"rows"`
	CreatedAt time.Time `json:"createdAt"`
}
type Actor struct{ Org, User string }

type Service struct {
	pool *pgxpool.Pool
	wake chan struct{}
}

func New(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, wake: make(chan struct{}, 1)}
}

// SET LOCAL keeps RLS bound to this transaction even when connections are reused.
func tenant[T any](ctx context.Context, pool *pgxpool.Pool, org string, work func(*store.Queries) (T, error)) (T, error) {
	var result T
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT set_config('app.org_id',$1,true)", org); err != nil {
			return err
		}
		var err error
		result, err = work(store.New(tx))
		return err
	})
	return result, err
}

func asAdmin[T any](ctx context.Context, s *Service, a Actor, write bool, work func(*store.Queries, string) (T, error)) (T, error) {
	return tenant(ctx, s.pool, a.Org, func(q *store.Queries) (T, error) {
		params := store.AdminParams{OrgId: a.Org, UserId: a.User}
		var member string
		var err error
		if write {
			// Serialize the quota check and idempotency lookup for this member only.
			member, err = q.LockCreator(ctx, store.LockCreatorParams(params))
		} else {
			member, err = q.Admin(ctx, params)
		}
		if err != nil {
			var zero T
			if errors.Is(err, pgx.ErrNoRows) {
				return zero, ErrForbidden
			}
			return zero, err
		}
		value, err := work(q, member)
		if errors.Is(err, pgx.ErrNoRows) {
			return value, ErrMissing
		}
		return value, err
	})
}

func (s *Service) Create(ctx context.Context, a Actor, year int32, key string) (Job, error) {
	job, err := asAdmin(ctx, s, a, true, func(q *store.Queries, m string) (Job, error) {
		if err := q.PurgeOld(ctx, store.PurgeOldParams{OrgId: a.Org, MemberId: m}); err != nil {
			return Job{}, err
		}
		previous, err := q.ByKey(ctx, store.ByKeyParams{OrgId: a.Org, MemberId: m, Key: key})
		if err == nil {
			if previous.Year != year {
				return Job{}, ErrConflict
			}
			return Job(previous), nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return Job{}, err
		}
		count, err := q.CountRecent(ctx, store.CountRecentParams{OrgId: a.Org, MemberId: m})
		if err != nil {
			return Job{}, err
		}
		if count >= 20 {
			return Job{}, ErrLimit
		}
		exists, err := q.HasYear(ctx, store.HasYearParams{OrgId: a.Org, Year: year})
		if err != nil {
			return Job{}, err
		}
		if !exists {
			return Job{}, ErrYear
		}
		row, err := q.Enqueue(ctx, store.EnqueueParams{OrgId: a.Org, MemberId: m, Year: year, Key: key})
		if err != nil {
			return Job{}, err
		}
		return Job(row), q.Audit(ctx, store.AuditParams{OrgId: a.Org, MemberId: m, Target: row.ID, After: strconv.Itoa(int(year))})
	})
	if err == nil && job.Status == "queued" {
		// The durable queue is authoritative. Coalesce wake-ups if workers are busy.
		select {
		case s.wake <- struct{}{}:
		default:
		}
	}
	return job, err
}

func (s *Service) List(ctx context.Context, a Actor, year, limit, offset int32) ([]Job, error) {
	return asAdmin(ctx, s, a, false, func(q *store.Queries, m string) ([]Job, error) {
		rows, err := q.History(ctx, store.HistoryParams{OrgId: a.Org, MemberId: m, FilterYear: year, PageSize: limit, PageOffset: offset})
		jobs := make([]Job, len(rows))
		for i, r := range rows {
			jobs[i] = Job(r)
		}
		return jobs, err
	})
}

func (s *Service) Get(ctx context.Context, a Actor, id string) (Job, error) {
	return asAdmin(ctx, s, a, false, func(q *store.Queries, m string) (Job, error) {
		row, err := q.Job(ctx, store.JobParams{OrgId: a.Org, MemberId: m, ID: id})
		return Job(row), err
	})
}

func (s *Service) File(ctx context.Context, a Actor, id string) ([]byte, error) {
	return asAdmin(ctx, s, a, false, func(q *store.Queries, m string) ([]byte, error) {
		row, err := q.Download(ctx, store.DownloadParams{OrgId: a.Org, MemberId: m, ID: id})
		if err != nil {
			return nil, err
		}
		if row.Status != "ready" {
			return nil, ErrPending
		}
		return row.Csv, nil
	})
}
