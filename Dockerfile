FROM ubuntu:24.04 AS build
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential curl ca-certificates file pkg-config \
      libwebkit2gtk-4.1-dev libssl-dev librsvg2-dev libxdo-dev \
    && rm -rf /var/lib/apt/lists/*
# bookworm: glibc mais antiga que a do ubuntu 24.04, então o node roda aqui
COPY --from=node:24-bookworm-slim /usr/local/ /usr/local/
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal
ENV PATH=/root/.cargo/bin:$PATH

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN --mount=type=cache,target=/root/.cargo/registry \
    --mount=type=cache,target=/app/src-tauri/target \
    npx tauri icon design/icon.svg \
 && npm run build \
 && (cd src-tauri && cargo test --release) \
 && rm -rf src-tauri/target/release/bundle/deb \
 && npx tauri build --bundles deb \
 && mkdir /out && cp src-tauri/target/release/bundle/deb/*.deb /out/

FROM scratch
COPY --from=build /out/ /
