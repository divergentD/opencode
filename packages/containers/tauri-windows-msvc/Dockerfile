# Cross-compile OpenCode desktop for Windows using cargo-xwin (MSVC toolchain).
# Tauri CLI natively generates an NSIS installer with this approach.
#
# Build:
#   docker build -f packages/containers/tauri-windows-msvc/Dockerfile -t opencode-windows-msvc .
#
# Extract installer:
#   docker run --rm -v "$PWD/output:/out" opencode-windows-msvc
#
# The resulting NSIS installer is written to ./output/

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
    # LLVM toolchain for cargo-xwin
    llvm \
    lld \
    clang \
    # NSIS installer compiler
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
  && rustup target add x86_64-pc-windows-msvc \
  && cargo install --locked cargo-xwin

# ---------- NSIS Tauri plugin ----------
RUN mkdir -p /root/.cache/tauri/NSIS/Plugins/x86-unicode/additional \
  && curl -fsSL -o /root/.cache/tauri/NSIS/Plugins/x86-unicode/additional/nsis_tauri_utils.dll \
    "https://github.com/tauri-apps/nsis-tauri-utils/releases/download/nsis_tauri_utils-v0.5.3/nsis_tauri_utils.dll"

# ---------- Build ----------
FROM base AS build

WORKDIR /src
COPY . .

# Install JS dependencies
RUN bun install

# Build CLI sidecar for Windows
RUN cd packages/opencode && bun run ./script/build.ts

# Place sidecar with MSVC target naming
RUN mkdir -p packages/desktop/src-tauri/sidecars \
  && cp packages/opencode/dist/opencode-windows-x64/bin/opencode.exe \
    packages/desktop/src-tauri/sidecars/opencode-cli-x86_64-pc-windows-msvc.exe

# Cross-compile Tauri desktop app with cargo-xwin and generate NSIS installer
RUN cd packages/desktop \
  && RUST_TARGET=x86_64-pc-windows-msvc bunx @tauri-apps/cli build \
    --runner cargo-xwin \
    --target x86_64-pc-windows-msvc \
    --no-sign \
    --config tauri.prod.conf.json \
    --config '{"bundle":{"targets":["nsis"]}}'

# ---------- Output ----------
FROM scratch AS output

COPY --from=build /src/packages/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/OpenCode.exe /OpenCode.exe
COPY --from=build /src/packages/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/opencode-cli.exe /opencode-cli.exe
COPY --from=build /src/packages/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/ /nsis/
