FROM mirror.gcr.io/library/golang:1.26-bookworm AS build
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /reports ./cmd/reports

FROM mirror.gcr.io/library/alpine:3.22
COPY --from=build /reports /usr/local/bin/reports
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["reports"]
