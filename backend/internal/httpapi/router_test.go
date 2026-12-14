package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/maqiuoo/CampusDesk/backend/internal/budget"
)

type fakeReports struct{ Reports }

func (fakeReports) Transfer(_ context.Context, a budget.Actor, input budget.TransferInput, key string) (string, error) {
	if a.User != "owner" {
		return "", budget.ErrForbidden
	}
	if input.Amount > 1000 {
		return "", budget.ErrFunds
	}
	return key, nil
}

func TestTransfer(t *testing.T) {
	router := New(fakeReports{}, "test", nil)
	for _, tc := range []struct {
		user, body string
		status     int
	}{
		{"owner", `{"amount":1000}`, 200},
		{"viewer", `{"amount":1000}`, 403},
		{"owner", `{"amount":1001}`, 409},
		{"owner", `{"amount":1.5}`, 400},
		{"owner", `{"amount":1,"role":"Admin"}`, 400},
		{"owner", `{"amount":1}{}`, 400},
	} {
		req := httptest.NewRequest(http.MethodPost, "/v1/test-lab/transfers", strings.NewReader(tc.body))
		req.Header.Set("X-Campus-User", tc.user)
		req.Header.Set("Authorization", "Bearer test")
		req.Header.Set("Idempotency-Key", uuid.NewString())
		result := httptest.NewRecorder()
		router.ServeHTTP(result, req)
		if result.Code != tc.status || !json.Valid(result.Body.Bytes()) {
			t.Fatalf("%d %s", result.Code, result.Body)
		}
	}
}

func (fakeReports) Create(_ context.Context, a budget.Actor, year int32, key string) (budget.Job, error) {
	if a.Org != "test-lab" || a.User != "owner" {
		return budget.Job{}, budget.ErrForbidden
	}
	if year != 2026 {
		return budget.Job{}, budget.ErrYear
	}
	return budget.Job{ID: key, Year: year, Status: "queued"}, nil
}

func (fakeReports) Get(_ context.Context, a budget.Actor, id string) (budget.Job, error) {
	return budget.Job{ID: id, Year: 2026, Status: "ready"}, nil
}

func TestCreate(t *testing.T) {
	key := uuid.NewString()
	router := New(fakeReports{}, "test", nil)
	for _, tc := range []struct {
		name, user, key, body, token string
		status                       int
	}{
		{"accepted", "owner", key, `{"year":2026}`, "test", 202},
		{"no auth", "owner", key, `{"year":2026}`, "", 403},
		{"no permission", "viewer", key, `{"year":2026}`, "test", 403},
		{"invalid key", "owner", "x", `{"year":2026}`, "test", 400},
		{"extra input", "owner", key, `{"year":2026,"role":"Admin"}`, "test", 400},
		{"no budget", "owner", key, `{"year":2025}`, "test", 422},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/v1/test-lab/exports", strings.NewReader(tc.body))
			req.Header.Set("X-Campus-User", tc.user)
			req.Header.Set("Authorization", "Bearer "+tc.token)
			req.Header.Set("Idempotency-Key", tc.key)
			result := httptest.NewRecorder()
			router.ServeHTTP(result, req)
			if result.Code != tc.status || !json.Valid(result.Body.Bytes()) || result.Header().Get("X-Request-Id") == "" {
				t.Fatalf("%d %s", result.Code, result.Body)
			}
		})
	}
}

func TestSSEReconnect(t *testing.T) {
	router := New(fakeReports{}, "test", nil)
	url := "/v1/test-lab/exports/" + uuid.NewString() + "/events"
	for range 2 {
		req := httptest.NewRequest(http.MethodGet, url, nil)
		req.Header.Set("Authorization", "Bearer test")
		req.Header.Set("X-Campus-User", "owner")
		result := httptest.NewRecorder()
		router.ServeHTTP(result, req)
		if !result.Flushed || result.Header().Get("Content-Type") != "text/event-stream" || !strings.Contains(result.Body.String(), `"status":"ready"`) {
			t.Fatal(result.Body)
		}
	}
}
