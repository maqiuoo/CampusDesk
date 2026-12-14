package budget

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/maqiuoo/CampusDesk/backend/internal/store"
)

var (
	ErrTransfer   = errors.New("invalid")
	ErrFunds      = errors.New("budget")
	ErrFiscalYear = errors.New("different_year")
	ErrCapacity   = errors.New("allocation_limit")
)

type TransferInput struct {
	FromID string `json:"fromId"`
	ToID   string `json:"toId"`
	Amount int32  `json:"amount"`
	Reason string `json:"reason"`
}

func (s *Service) Transfer(ctx context.Context, a Actor, input TransferInput, key string) (string, error) {
	input.Reason = strings.TrimSpace(input.Reason)
	if uuid.Validate(input.FromID) != nil || uuid.Validate(input.ToID) != nil ||
		input.FromID == input.ToID || input.Amount <= 0 || input.Reason == "" ||
		utf8.RuneCountInString(input.Reason) > 120 || strings.ContainsRune(input.Reason, 0) {
		return "", ErrTransfer
	}
	return asAdmin(ctx, s, a, true, func(q *store.Queries, member string) (string, error) {
		old, err := q.TransferByKey(ctx, store.TransferByKeyParams{OrgId: a.Org, MemberId: member, Key: key})
		if err == nil {
			if input != (TransferInput{old.FromId, old.ToId, old.Amount, old.Reason}) {
				return "", ErrConflict
			}
			return old.ID, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return "", err
		}
		return move(ctx, q, a.Org, member, key, input)
	})
}

func move(ctx context.Context, q *store.Queries, org, member, key string, input TransferInput) (string, error) {
	// Opposing transfers must take the same locks in the same order. The
	// balance query needs a fresh READ COMMITTED snapshot after any wait.
	ids := []string{input.FromID, input.ToID}
	slices.Sort(ids)
	for _, id := range ids {
		n, err := q.LockBudget(ctx, store.LockBudgetParams{OrgId: org, ID: id})
		if err != nil {
			return "", err
		}
		if n != 1 {
			return "", ErrMissing
		}
	}
	from, err := q.Allocation(ctx, store.AllocationParams{OrgId: org, ID: input.FromID})
	if err != nil {
		return "", err
	}
	to, err := q.Allocation(ctx, store.AllocationParams{OrgId: org, ID: input.ToID})
	if err != nil {
		return "", err
	}
	if from.Year != to.Year {
		return "", ErrFiscalYear
	}
	used, err := q.CommittedAndSpent(ctx, store.CommittedAndSpentParams{OrgId: org, BudgetId: input.FromID})
	if err != nil {
		return "", err
	}
	if input.Amount > from.Total || int64(from.Total-input.Amount) < used {
		return "", ErrFunds
	}
	if to.Total > math.MaxInt32-input.Amount {
		return "", ErrCapacity
	}
	n, err := q.MoveAllocation(ctx, store.MoveAllocationParams{
		OrgId: org, Source: input.FromID, Destination: input.ToID, Amount: input.Amount,
	})
	if err != nil {
		return "", err
	}
	if n != 2 {
		return "", ErrMissing
	}
	id, err := q.RecordTransfer(ctx, store.RecordTransferParams{
		OrgId: org, MemberId: member, Key: key, FromId: input.FromID, ToId: input.ToID, Amount: input.Amount, Reason: input.Reason,
	})
	if err != nil {
		return "", err
	}
	err = q.AuditTransfer(ctx, store.AuditTransferParams{
		OrgId: org, MemberId: member, Target: id,
		Before: fmt.Sprintf("%s ¥%d / %s ¥%d", from.Name, from.Total, to.Name, to.Total),
		After:  fmt.Sprintf("%s ¥%d / %s ¥%d (%s)", from.Name, from.Total-input.Amount, to.Name, to.Total+input.Amount, input.Reason),
	})
	return id, err
}
