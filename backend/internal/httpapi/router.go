package httpapi

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/maqiuoo/CampusDesk/backend/internal/budget"
)

type Reports interface {
	Transfer(context.Context, budget.Actor, budget.TransferInput, string) (string, error)
	Create(context.Context, budget.Actor, int32, string) (budget.Job, error)
	List(context.Context, budget.Actor, int32, int32, int32) ([]budget.Job, error)
	Get(context.Context, budget.Actor, string) (budget.Job, error)
	File(context.Context, budget.Actor, string) ([]byte, error)
}

type api struct {
	reports  Reports
	requests atomic.Uint64
	failures atomic.Uint64
}

var invalid = errors.New("invalid")
var codeStatus = map[error]int{
	budget.ErrTransfer: 400, budget.ErrFunds: 409, budget.ErrFiscalYear: 422, budget.ErrCapacity: 409,
	invalid: 400, budget.ErrForbidden: 403, budget.ErrMissing: 404, budget.ErrPending: 409,
	budget.ErrConflict: 409, budget.ErrLimit: 429, budget.ErrYear: 422,
}
var slug = regexp.MustCompile("^[a-z][a-z0-9-]{2,39}$")

func New(reports Reports, token string, health func(context.Context) error) http.Handler {
	a := &api{reports: reports}
	r := chi.NewRouter()
	r.Use(middleware.RequestID, a.log, middleware.Recoverer)
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := health(ctx); err != nil {
			problem(w, err)
			return
		}
		jsonResponse(w, 200, map[string]bool{"ok": true})
	})
	r.Group(func(r chi.Router) {
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if token == "" || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+token)) != 1 {
					problem(w, budget.ErrForbidden)
					return
				}
				next.ServeHTTP(w, r)
			})
		})
		r.Get("/metrics", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/plain; version=0.0.4")
			fmt.Fprintf(w, "campus_requests_total %d\ncampus_errors_total %d\n", a.requests.Load(), a.failures.Load())
		})
		r.With(identity).Post("/v1/{org}/transfers", a.transfer)
		r.Route("/v1/{org}/exports", func(r chi.Router) {
			r.Use(identity)
			r.Get("/", a.list)
			r.Post("/", a.create)
			r.Get("/{id}/file", a.download)
			r.Get("/{id}/events", a.events)
		})
	})
	return r
}

func (a *api) log(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		wrapped := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		id := middleware.GetReqID(r.Context())
		w.Header().Set("X-Request-Id", id)
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(wrapped, r)
		a.requests.Add(1)
		if wrapped.Status() >= 500 {
			a.failures.Add(1)
		}
		slog.Info("http", "id", id, "route", chi.RouteContext(r.Context()).RoutePattern(), "status", wrapped.Status(), "ms", time.Since(start).Milliseconds())
	})
}

type actorKey struct{}

func identity(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a := budget.Actor{Org: chi.URLParam(r, "org"), User: r.Header.Get("X-Campus-User")}
		if !slug.MatchString(a.Org) || a.User == "" {
			problem(w, invalid)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
		defer cancel()
		next.ServeHTTP(w, r.WithContext(context.WithValue(ctx, actorKey{}, a)))
	})
}
func actor(r *http.Request) budget.Actor { return r.Context().Value(actorKey{}).(budget.Actor) }

func jsonResponse(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func problem(w http.ResponseWriter, err error) {
	status, ok := codeStatus[err]
	code := "unavailable"
	if ok {
		code = err.Error()
	} else {
		status = 503
		slog.Error("report request failed", "id", w.Header().Get("X-Request-Id"), "error", err)
	}
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"code": code, "status": status, "requestId": w.Header().Get("X-Request-Id")})
}

func decodeWrite(w http.ResponseWriter, r *http.Request, body any) (string, bool) {
	key, err := uuid.Parse(r.Header.Get("Idempotency-Key"))
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
	dec.DisallowUnknownFields()
	if err != nil || dec.Decode(body) != nil || dec.Decode(new(any)) != io.EOF {
		problem(w, invalid)
		return "", false
	}
	return key.String(), true
}

func (a *api) transfer(w http.ResponseWriter, r *http.Request) {
	var input budget.TransferInput
	key, ok := decodeWrite(w, r, &input)
	if !ok {
		return
	}
	id, err := a.reports.Transfer(r.Context(), actor(r), input, key)
	if err != nil {
		problem(w, err)
		return
	}
	jsonResponse(w, 200, map[string]string{"id": id})
}

func (a *api) create(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Year int32 `json:"year"`
	}
	key, ok := decodeWrite(w, r, &body)
	if !ok {
		return
	}
	if body.Year < 1900 || body.Year > 9999 {
		problem(w, invalid)
		return
	}
	job, err := a.reports.Create(r.Context(), actor(r), body.Year, key)
	if err != nil {
		problem(w, err)
		return
	}
	jsonResponse(w, 202, job)
}

func number(r *http.Request, key string, fallback, min, max int32) (int32, bool) {
	raw := r.URL.Query().Get(key)
	if raw == "" {
		return fallback, true
	}
	v, err := strconv.ParseInt(raw, 10, 32)
	return int32(v), err == nil && int32(v) >= min && int32(v) <= max
}
func (a *api) list(w http.ResponseWriter, r *http.Request) {
	year, y := number(r, "year", 0, 1900, 9999)
	limit, l := number(r, "limit", 10, 1, 20)
	offset, o := number(r, "offset", 0, 0, 20)
	if !y || !l || !o {
		problem(w, invalid)
		return
	}
	jobs, err := a.reports.List(r.Context(), actor(r), year, limit, offset)
	if err != nil {
		problem(w, err)
		return
	}
	jsonResponse(w, 200, jobs)
}

func (a *api) download(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if uuid.Validate(id) != nil {
		problem(w, invalid)
		return
	}
	data, err := a.reports.File(r.Context(), actor(r), id)
	if err != nil {
		problem(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="budget-`+id+`.csv"`)
	_, _ = w.Write(data)
}

// Emit the latest snapshot on every connection. A short stream lifetime also
// makes EventSource renew the browser session via the gateway on reconnect.
func (a *api) events(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if uuid.Validate(id) != nil {
		problem(w, invalid)
		return
	}
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var last string
	for {
		job, err := a.reports.Get(r.Context(), actor(r), id)
		if err != nil {
			if last == "" {
				problem(w, err)
			}
			return
		}
		if last == "" {
			w.Header().Set("Content-Type", "text/event-stream")
			w.Header().Set("X-Accel-Buffering", "no")
		}
		if job.Status != last {
			data, _ := json.Marshal(job)
			_, err = fmt.Fprintf(w, "data: %s\n\n", data)
			last = job.Status
		} else {
			_, err = io.WriteString(w, ": heartbeat\n\n")
		}
		if err != nil || http.NewResponseController(w).Flush() != nil || last == "ready" || last == "failed" {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-tick.C:
		}
	}
}
