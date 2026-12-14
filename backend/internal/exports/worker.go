package exports

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"log/slog"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/maqiuoo/CampusDesk/backend/internal/store"
)

func (s *Service) Run(ctx context.Context, workers int) {
	var group sync.WaitGroup
	for range workers {
		group.Go(func() {
			tick := time.NewTicker(2 * time.Second)
			defer tick.Stop()
			for ctx.Err() == nil {
				select {
				case <-ctx.Done():
					return
				case <-s.wake:
				case <-tick.C:
				}
				if err := s.drain(ctx); err != nil && ctx.Err() == nil {
					slog.Error("export queue unavailable", "error", err)
				}
			}
		})
	}
	group.Wait()
}

func (s *Service) drain(ctx context.Context) error {
	for ctx.Err() == nil {
		poll, cancel := context.WithTimeout(ctx, 5*time.Second)
		rows, err := s.pool.Query(poll, "SELECT slug FROM public.export_tenants()")
		if err != nil {
			cancel()
			return err
		}
		orgs, err := pgx.CollectRows(rows, pgx.RowTo[string])
		cancel()
		if err != nil {
			return err
		}
		claimed := false
		for _, org := range orgs {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			claim, cancel := context.WithTimeout(ctx, 5*time.Second)
			job, err := tenant(claim, s.pool, org, func(q *store.Queries) (store.ClaimRow, error) { return q.Claim(claim, org) })
			cancel()
			if errors.Is(err, pgx.ErrNoRows) {
				continue
			}
			if err != nil {
				slog.Error("export claim", "org", org, "error", err)
				continue
			}
			claimed = true
			if job.Status == "running" {
				s.process(ctx, job)
			}
		}
		if !claimed {
			return nil
		}
	}
	return ctx.Err()
}

// Claim commits a 30s lease. The attempt counter fences a late worker after a reclaim.
func (s *Service) process(ctx context.Context, job store.ClaimRow) {
	start := time.Now()
	work, cancel := context.WithTimeout(ctx, 15*time.Second)
	changed, err := tenant(work, s.pool, job.OrgId, func(q *store.Queries) (int64, error) {
		rows, err := q.Summary(work, store.SummaryParams{OrgId: job.OrgId, Year: job.Year})
		if err != nil {
			return 0, err
		}
		data, err := encodeCSV(job.Year, rows)
		if err != nil {
			return 0, err
		}
		return q.Finish(work, store.FinishParams{Csv: data, Rows: int32(len(rows)), ID: job.ID, Attempts: job.Attempts})
	})
	cancel()
	log := slog.With("job", job.ID, "attempt", job.Attempts, "duration_ms", time.Since(start).Milliseconds())
	if err == nil {
		if changed == 1 {
			log.Info("budget export ready")
		}
		return
	}
	log.Warn("budget export failed", "error", err)
	if ctx.Err() != nil {
		return
	}
	recovery, stop := context.WithTimeout(ctx, 3*time.Second)
	defer stop()
	_, err = tenant(recovery, s.pool, job.OrgId, func(q *store.Queries) (int64, error) {
		return q.Retry(recovery, store.RetryParams{ID: job.ID, Attempts: job.Attempts})
	})
	if err != nil {
		log.Error("export retry deferred to lease expiry", "error", err)
	}
}

func encodeCSV(year int32, rows []store.SummaryRow) ([]byte, error) {
	if len(rows) > 5000 {
		return nil, errors.New("too many budget categories")
	}
	var buf bytes.Buffer
	// Reserve a typical row (UUID, short Japanese label and five numbers).
	buf.Grow(128 + 96*len(rows))
	buf.WriteString("\xef\xbb\xbf")
	w := csv.NewWriter(&buf)
	w.UseCRLF = true
	if err := w.Write([]string{"年度", "費目ID", "費目名", "配分（円）", "見込（円）", "実績（円）", "残高（円）"}); err != nil {
		return nil, err
	}
	yearText := strconv.Itoa(int(year))
	for _, r := range rows {
		name := r.Name
		// Spreadsheet programs can interpret a user-entered category as a formula.
		if first := strings.TrimSpace(name); first != "" && strings.ContainsAny(first[:1], "=+-@") {
			name = "'" + name
		}
		total := int64(r.Total)
		if err := w.Write([]string{
			yearText, r.ID, name, strconv.FormatInt(total, 10),
			strconv.FormatInt(r.Planned, 10), strconv.FormatInt(r.Actual, 10),
			strconv.FormatInt(total-r.Planned-r.Actual, 10),
		}); err != nil {
			return nil, err
		}
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}
