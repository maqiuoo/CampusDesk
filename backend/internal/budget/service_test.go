package budget

import (
	"bytes"
	"context"
	"errors"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/maqiuoo/CampusDesk/backend/internal/store"
)

func check(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func fixture(t *testing.T, pool *pgxpool.Pool, a Actor) {
	t.Helper()
	ctx := t.Context()
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		batch := &pgx.Batch{}
		batch.Queue("SELECT set_config('app.org_id',$1,true)", a.Org)
		batch.Queue(`INSERT INTO "Organization" ("orgId",name,kind,year) VALUES ($1,'Test','lab',2026)`, a.Org)
		for _, role := range []string{"Owner", "Admin", "Viewer"} {
			user := a.User + role
			if role == "Owner" {
				user = a.User
			}
			batch.Queue(`INSERT INTO "User" (id,name,email,"updatedAt") VALUES ($1,'Test',$2,now()) ON CONFLICT (id) DO NOTHING`, user, user+"@example.invalid")
			batch.Queue(`INSERT INTO "Member" (id,"orgId","userId",name,role) VALUES (gen_random_uuid(),$1,$2,'Test',$3)`, a.Org, user, role)
		}
		batch.Queue(`INSERT INTO "Budget" (id,"orgId",name,total,year) VALUES (gen_random_uuid(),$1,'備品',1000,2026)`, a.Org)
		return tx.SendBatch(ctx, batch).Close()
	})
	check(t, err)
}

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL to an isolated reports_test database")
	}
	ctx := t.Context()
	pool, err := pgxpool.New(ctx, url)
	check(t, err)
	t.Cleanup(pool.Close)
	if pool.Config().ConnConfig.Database != "reports_test" || pool.Config().ConnConfig.User != "campus_app" {
		t.Fatal("use campus_app on reports_test")
	}
	return pool
}

func TestQueue(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	svc := New(pool)
	a := Actor{"t-" + uuid.NewString(), uuid.NewString()}
	other := Actor{"t-" + uuid.NewString(), a.User}
	fixture(t, pool, a)
	fixture(t, pool, other)
	if _, err := svc.Create(ctx, Actor{a.Org, a.User + "Viewer"}, 2026, uuid.NewString()); err != ErrForbidden {
		t.Fatal(err)
	}
	if _, err := svc.Create(ctx, a, 2025, uuid.NewString()); err != ErrYear {
		t.Fatal(err)
	}

	key := uuid.NewString()
	var wg sync.WaitGroup
	ids := make(chan string, 12)
	for range cap(ids) {
		wg.Go(func() {
			job, err := svc.Create(ctx, a, 2026, key)
			if err != nil {
				t.Error(err)
			}
			ids <- job.ID
		})
	}
	wg.Wait()
	close(ids)
	id := <-ids
	for actual := range ids {
		if actual != id {
			t.Fatal("duplicate job")
		}
	}
	jobs, err := svc.List(ctx, a, 2026, 20, 0)
	check(t, err)
	if len(jobs) != 1 || jobs[0].ID != id {
		t.Fatal(jobs)
	}
	if _, err := svc.Create(ctx, a, 2025, key); err != ErrConflict {
		t.Fatal(err)
	}
	if _, err := svc.File(ctx, a, id); err != ErrPending {
		t.Fatal(err)
	}
	for _, actor := range []Actor{other, {a.Org, a.User + "Admin"}} {
		if _, err := svc.Get(ctx, actor, id); err != ErrMissing {
			t.Fatal(err)
		}
	}
	var visible int
	check(t, pool.QueryRow(ctx, `SELECT count(*) FROM "BudgetExport" WHERE id=$1`, id).Scan(&visible))
	if visible != 0 {
		t.Fatal("RLS context leaked")
	}

	claim := func() (store.ClaimRow, error) {
		return tenant(ctx, pool, a.Org, func(q *store.Queries) (store.ClaimRow, error) { return q.Claim(ctx, a.Org) })
	}
	winners := make(chan store.ClaimRow, 2)
	for range 2 {
		wg.Go(func() {
			job, err := claim()
			if err == nil {
				winners <- job
			} else if !errors.Is(err, pgx.ErrNoRows) {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if len(winners) != 1 {
		t.Fatalf("claims: %d", len(winners))
	}
	first := <-winners
	expire := func(id string) {
		check(t, pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SELECT set_config('app.org_id',$1,true)", a.Org); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `UPDATE "BudgetExport" SET "availableAt"=now() WHERE id=$1`, id)
			return err
		}))
	}
	expire(id)
	second, err := claim()
	check(t, err)
	if second.Attempts != 2 || second.ID != first.ID {
		t.Fatal(second)
	}
	svc.process(ctx, first)
	if _, err := svc.File(ctx, a, id); err != ErrPending {
		t.Fatal("stale completion", err)
	}
	svc.process(ctx, second)
	data, err := svc.File(ctx, a, id)
	check(t, err)
	if !bytes.Contains(data, []byte("備品,1000,0,0,1000")) {
		t.Fatal(string(data))
	}
	if _, err := svc.File(ctx, other, id); err != ErrMissing {
		t.Fatal(err)
	}

	failure, err := svc.Create(ctx, a, 2026, uuid.NewString())
	check(t, err)
	for i := 1; i <= 3; i++ {
		job, err := claim()
		check(t, err)
		changed, err := tenant(ctx, pool, a.Org, func(q *store.Queries) (int64, error) {
			return q.Retry(ctx, store.RetryParams{ID: job.ID, Attempts: job.Attempts})
		})
		check(t, err)
		if changed != 1 || job.Attempts != int32(i) {
			t.Fatal(job)
		}
		if _, err := claim(); !errors.Is(err, pgx.ErrNoRows) {
			t.Fatal("retry without backoff", err)
		}
		expire(job.ID)
	}
	failed, err := svc.Get(ctx, a, failure.ID)
	check(t, err)
	if failed.Status != "failed" {
		t.Fatal(failed)
	}

	for range 18 {
		_, err := svc.Create(ctx, a, 2026, uuid.NewString())
		check(t, err)
	}
	if _, err := svc.Create(ctx, a, 2026, uuid.NewString()); err != ErrLimit {
		t.Fatal(err)
	}
	run, stop := context.WithCancel(ctx)
	defer stop()
	wg.Go(func() { svc.Run(run, 2) })
	deadline := time.Now().Add(10 * time.Second)
	for {
		list, err := svc.List(ctx, a, 2026, 20, 0)
		if err != nil || time.Now().After(deadline) {
			stop()
			wg.Wait()
			t.Fatal("worker timeout", err)
		}
		ready := 0
		for _, job := range list {
			if job.Status == "ready" {
				ready++
			}
		}
		if ready == 19 {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	stop()
	wg.Wait()
}
