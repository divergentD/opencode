# Cross-compile OpenCode desktop for Windows using MinGW-w64 (GNU toolchain).
#
# Build:
#   docker build -f packages/containers/tauri-windows-gnu/Dockerfile -t opencode-windows-gnu .
#
# Extract artifacts:
#   docker build -f packages/containers/tauri-windows-gnu/Dockerfile --target output -o output-gnu .
#
# The resulting NSIS installer and binaries are written to ./output-gnu/

FROM ubuntu:24.04 AS base

SHELL ["/bin/bash", "-c"]
ARG DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    curl \
    git \
    jq \
    pkg-config \
    python3 \
    unzip \
    xz-utils \
    zip \
    gcc-mingw-w64-x86-64 \
    g++-mingw-w64-x86-64 \
    nsis \
  && rm -rf /var/lib/apt/lists/*

# ---------- Node.js ----------
ARG NODE_VERSION=24.4.0
RUN set -euo pipefail; \
  arch=$(uname -m); node_arch=x64; \
  if [ "$arch" = "aarch64" ]; then node_arch=arm64; fi; \
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${node_arch}.tar.xz" \
  | tar -xJf - -C /usr/local --strip-components=1; \
  corepack enable

# ---------- Bun ----------
ARG BUN_VERSION=1.3.5
ENV BUN_INSTALL=/opt/bun
ENV PATH=/opt/bun/bin:$PATH

RUN curl -fsSL https://bun.sh/install | bash -s -- "bun-v${BUN_VERSION}"

# ---------- Rust ----------
ARG RUST_TOOLCHAIN=stable
ENV CARGO_HOME=/opt/cargo
ENV RUSTUP_HOME=/opt/rustup
ENV PATH=/opt/cargo/bin:$PATH

RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain "${RUST_TOOLCHAIN}" \
  && rustup target add x86_64-pc-windows-gnu

# ---------- Build ----------
FROM base AS build

WORKDIR /src
COPY . .

# Install JS dependencies
RUN bun install

# Build CLI sidecar for Windows
RUN cd packages/opencode && bun run ./script/build.ts

# Place sidecar
RUN mkdir -p packages/desktop/src-tauri/sidecars \
  && cp packages/opencode/dist/opencode-windows-x64/bin/opencode.exe \
    packages/desktop/src-tauri/sidecars/opencode-cli-x86_64-pc-windows-gnu.exe

# Configure Cargo linker for cross-compilation
RUN mkdir -p packages/desktop/src-tauri/.cargo \
  && printf '[target.x86_64-pc-windows-gnu]\nlinker = "x86_64-w64-mingw32-gcc"\n' \
    > packages/desktop/src-tauri/.cargo/config.toml

# Cross-compile Tauri desktop app (no bundle — GNU target doesn't support NSIS via CLI)
RUN cd packages/desktop \
  && RUST_TARGET=x86_64-pc-windows-gnu bunx @tauri-apps/cli build \
    --target x86_64-pc-windows-gnu --no-bundle \
    --config src-tauri/tauri.prod.conf.json

# Generate NSIS installer manually with makensis (all paths must be absolute)
RUN set -euo pipefail; \
  RELEASE_DIR=/src/packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release; \
  OUT_DIR="${RELEASE_DIR}/bundle/nsis"; \
  mkdir -p "$OUT_DIR"; \
  VERSION=$(jq -r .version packages/desktop/package.json); \
  makensis -INPUTCHARSET UTF8 \
    "-DOUTFILE=${OUT_DIR}/OpenCode_${VERSION}_x64-setup.exe" \
    "-DVERSION=${VERSION}" \
    "-DMAINBINARYSRCPATH=${RELEASE_DIR}/OpenCode.exe" \
    "-DWEBVIEW2LOADERSRCPATH=${RELEASE_DIR}/WebView2Loader.dll" \
    "-DSIDECARSRCPATH=/src/packages/desktop/src-tauri/sidecars/opencode-cli-x86_64-pc-windows-gnu.exe" \
    packages/containers/tauri-windows-gnu/installer.nsi

# ---------- Output ----------
FROM scratch AS output

COPY --from=build /src/packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release/OpenCode.exe /OpenCode.exe
COPY --from=build /src/packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release/opencode-cli.exe /opencode-cli.exe
COPY --from=build /src/packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/ /nsis/
