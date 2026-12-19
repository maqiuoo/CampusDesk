package budget

import (
	"errors"
	"math"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/maqiuoo/CampusDesk/backend/internal/store"
)

func TestTransfer(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	svc := New(pool)
	owner := Actor{"t-" + uuid.NewString(), uuid.NewString()}
	admin := Actor{owner.Org, owner.User + "Admin"}
	other := Actor{"t-" + uuid.NewString(), owner.User}
	fixture(t, pool, owner)
	fixture(t, pool, other)
	add := func(org string, year, total int) string {
		id := uuid.NewString()
		check(t, pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SELECT set_config('app.org_id',$1,true)", org); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, `INSERT INTO "Budget" (id,"orgId",name,total,year) VALUES ($1,$2,'Budget',$3,$4)`, id, org, total, year)
			return err
		}))
		return id
	}
	from, to := add(owner.Org, 2026, 1000), add(owner.Org, 2026, 0)
	input := TransferInput{from, to, 600, "学会出張"}
	assertState := func(wantFrom, count int) {
		t.Helper()
		check(t, pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SELECT set_config('app.org_id',$1,true)", owner.Org); err != nil {
				return err
			}
			var src, dst, transfers, audits int
			err := tx.QueryRow(ctx, `SELECT
				(SELECT total FROM "Budget" WHERE id=$1),
				(SELECT total FROM "Budget" WHERE id=$2),
				(SELECT count(*) FROM "BudgetTransfer"),
				(SELECT count(*) FROM "Audit" WHERE action='budget.transfer')`, from, to).Scan(&src, &dst, &transfers, &audits)
			if err == nil && (src != wantFrom || src+dst != 1000 || transfers != count || audits != count) {
				t.Errorf("allocations %d/%d, transfers %d, audits %d", src, dst, transfers, audits)
			}
			return err
		}))
	}
	for _, tc := range []struct {
		actor Actor
		input TransferInput
		want  error
	}{
		{Actor{owner.Org, owner.User + "Viewer"}, input, ErrForbidden},
		{other, input, ErrMissing},
		{owner, TransferInput{from, add(other.Org, 2026, 0), 1, "cross tenant"}, ErrMissing},
		{owner, TransferInput{from, add(owner.Org, 2025, 0), 1, "cross year"}, ErrFiscalYear},
		{owner, TransferInput{from, add(owner.Org, 2026, math.MaxInt32), 1, "overflow"}, ErrCapacity},
		{owner, TransferInput{from, from, 1, "self"}, ErrTransfer},
		{owner, TransferInput{from, to, -1, "negative"}, ErrTransfer},
		{owner, TransferInput{from, to, 1, "  "}, ErrTransfer},
	} {
		if _, err := svc.Transfer(ctx, tc.actor, tc.input, uuid.NewString()); err != tc.want {
			t.Fatalf("%+v: got %v, want %v", tc.input, err, tc.want)
		}
	}
	// Fail the transfer FK after both allocations have been updated.
	_, err := tenant(ctx, pool, owner.Org, func(q *store.Queries) (string, error) {
		return move(ctx, q, owner.Org, uuid.NewString(), uuid.NewString(), input)
	})
	var dbErr *pgconn.PgError
	if !errors.As(err, &dbErr) || dbErr.Code != "23503" {
		t.Fatal(err)
	}
	assertState(1000, 0)

	key := uuid.NewString()
	var wg sync.WaitGroup
	ids := make(chan string, 12)
	for range cap(ids) {
		wg.Go(func() {
			id, err := svc.Transfer(ctx, owner, input, key)
			if err != nil {
				t.Error(err)
			}
			ids <- id
		})
	}
	wg.Wait()
	close(ids)
	id := <-ids
	for got := range ids {
		if got == "" || got != id {
			t.Fatal("duplicate transfer")
		}
	}
	changed := input
	changed.Reason = "other"
	if _, err := svc.Transfer(ctx, owner, changed, key); err != ErrConflict {
		t.Fatal(err)
	}
	assertState(400, 1)

	// Different member locks force real contention on the shared budgets.
	for _, actor := range []Actor{owner, admin} {
		amount := TransferInput{from, to, 100, "out"}
		if actor == admin {
			amount = TransferInput{to, from, 100, "back"}
		}
		wg.Go(func() {
			if _, err := svc.Transfer(ctx, actor, amount, uuid.NewString()); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	assertState(400, 3)

	results := make(chan error, 2)
	for _, actor := range []Actor{owner, admin} {
		wg.Go(func() {
			_, err := svc.Transfer(ctx, actor, TransferInput{from, to, 400, "last funds"}, uuid.NewString())
			results <- err
		})
	}
	wg.Wait()
	first, second := <-results, <-results
	if !(first == nil && second == ErrFunds || second == nil && first == ErrFunds) {
		t.Fatalf("race: %v, %v", first, second)
	}
	assertState(0, 4)
}
