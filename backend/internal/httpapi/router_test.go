package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/maqiuoo/CampusDesk/backend/internal/exports"
)

type fakeReports struct{ Reports }

func (fakeReports) Create(_ context.Context, a exports.Actor, year int32, key string) (exports.Job, error) {
	if a.Org != "test-lab" || a.User != "owner" {
		return exports.Job{}, exports.ErrForbidden
	}
	if year != 2026 {
		return exports.Job{}, exports.ErrYear
	}
	return exports.Job{ID: key, Year: year, Status: "queued"}, nil
}

func (fakeReports) Get(_ context.Context, a exports.Actor, id string) (exports.Job, error) {
	return exports.Job{ID: id, Year: 2026, Status: "ready"}, nil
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
