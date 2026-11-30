FROM rust:1.89-bookworm AS builder
WORKDIR /build
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN cargo build --release --package magpie-lite

FROM debian:bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY --from=builder /build/target/release/magpie-lite /usr/local/bin/magpie-lite
ENV MAGPIE_CONFIG=/app/config.toml
EXPOSE 8090
CMD ["magpie-lite", "--config", "/app/config.toml", "serve", "--host", "0.0.0.0", "--port", "8090"]
