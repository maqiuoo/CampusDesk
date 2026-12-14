FROM mirror.gcr.io/library/golang:1.26.12-bookworm AS golang
FROM mirror.gcr.io/library/node:24.22.2-bookworm-slim

# gcc and libc are needed for go test -race.
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential ca-certificates curl git openssh-client sudo \
    && rm -rf /var/lib/apt/lists/* \
    && echo 'node ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/node \
    && chmod 0440 /etc/sudoers.d/node \
    && npm install -g pnpm@10.28.2

COPY --from=golang /usr/local/go /usr/local/go
ENV PATH="/usr/local/go/bin:/home/node/go/bin:${PATH}"

ARG TARGETARCH
RUN case "$TARGETARCH" in \
      amd64) digest=468aecee071bfe55e97fcbcac52ea0208eeca444f67736f3b8f0f3d6a106132e ;; \
      arm64) digest=dd9ab43b022ba3b3402054f99d7ae6e5efea33c949e869c3c66b214415e0c82d ;; \
      *) exit 1 ;; \
    esac \
    && curl --retry 3 -fsSL "https://downloads.sqlc.dev/sqlc_1.30.0_linux_${TARGETARCH}.tar.gz" -o /tmp/sqlc.tar.gz \
    && echo "$digest  /tmp/sqlc.tar.gz" | sha256sum -c - \
    && tar -xzf /tmp/sqlc.tar.gz -C /usr/local/bin sqlc \
    && rm /tmp/sqlc.tar.gz
