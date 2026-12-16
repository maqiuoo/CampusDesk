package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/maqiuoo/CampusDesk/backend/internal/budget"
	"github.com/maqiuoo/CampusDesk/backend/internal/httpapi"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := serve(); err != nil {
		slog.Error("reports stopped", "error", err)
		os.Exit(1)
	}
}

func serve() error {
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	token := os.Getenv("EXPORTS_TOKEN")
	dsn := os.Getenv("DATABASE_URL")
	if len(token) < 32 || dsn == "" {
		return errors.New("set DATABASE_URL and EXPORTS_TOKEN (minimum 32 bytes)")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return errors.New("invalid DATABASE_URL")
	}
	cfg.MaxConns = 8
	cfg.ConnConfig.ConnectTimeout = 4 * time.Second
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := pool.Ping(ctx); err != nil {
		return err
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	svc := budget.New(pool)
	server := &http.Server{
		Addr: net.JoinHostPort(os.Getenv("REPORTS_HOST"), port), Handler: httpapi.New(svc, token, pool.Ping),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
	}
	done := make(chan struct{})
	go func() { defer close(done); svc.Run(ctx, 2) }()
	stopped := make(chan error, 1)
	go func() { stopped <- server.ListenAndServe() }()
	select {
	case err = <-stopped:
		cancel()
	case <-ctx.Done():
		shutdown, stop := context.WithTimeout(context.Background(), 8*time.Second)
		defer stop()
		err = server.Shutdown(shutdown)
		if err != nil {
			_ = server.Close()
		}
	}
	<-done
	return err
}
