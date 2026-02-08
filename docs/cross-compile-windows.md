# 交叉编译 Windows

从 Linux 主机交叉编译 OpenCode 桌面应用的 Windows 版本。

提供两种方案：

- **方案 A（GNU 工具链）**：使用 MinGW-w64，通过手动调用 `makensis` 生成 NSIS 安装包。
- **方案 B（MSVC 工具链）**：使用 `cargo-xwin`，Tauri CLI 原生生成 NSIS 安装包。

两种方案均使用 `tauri.prod.conf.json` 构建正式版（productName: `OpenCode`，identifier: `ai.opencode.desktop`）。

---

## 构建产物

| 文件                           | 大小     | 说明                                           |
| ------------------------------ | -------- | ---------------------------------------------- |
| `OpenCode.exe`                 | ~52-73MB | Tauri 桌面 GUI（PE32+ GUI x86-64）             |
| `opencode-cli.exe`             | ~153MB   | CLI sidecar 二进制（PE32+ console x86-64）     |
| `WebView2Loader.dll`           | ~156KB   | WebView2 加载器（GNU 方案需要，MSVC 方案内嵌） |
| `OpenCode_x.x.x_x64-setup.exe` | ~74-78MB | NSIS 安装包                                    |

---

## 准备环境

以 Ubuntu 24.04 为例，需要：

- Bun 1.3+
- Rust stable（已验证 1.93.0）
- Node.js（用于 patchShebangs 等）

---

## 公共步骤

以下步骤两种方案共用。

### 安装项目依赖

```bash
bun install
```

### 构建 CLI sidecar

Bun 原生支持交叉编译到 Windows。

```bash
cd packages/opencode
bun run ./script/build.ts
```

Windows 二进制产出在 `dist/opencode-windows-x64/bin/opencode.exe`。

> 如果 models.dev API 不可达，构建脚本会在 fetch 阶段失败。可以通过提供本地 `MODELS_DEV_API_JSON` 文件或确保网络畅通来解决。

### 预下载 NSIS 插件

两种方案都需要 `nsis_tauri_utils.dll` 插件。Tauri 在打包时会自动下载，如果网络不稳定可以手动放置：

```bash
mkdir -p ~/.cache/tauri/NSIS/Plugins/x86-unicode/additional
curl -L -o ~/.cache/tauri/NSIS/Plugins/x86-unicode/additional/nsis_tauri_utils.dll \
  "https://github.com/tauri-apps/nsis-tauri-utils/releases/download/nsis_tauri_utils-v0.5.3/nsis_tauri_utils.dll"
```

---

## 方案 A：GNU 工具链 + 手动 NSIS 打包

### 安装系统依赖

```bash
sudo apt-get update
sudo apt-get install -y gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 nsis
```

### 添加 Rust 目标

```bash
rustup target add x86_64-pc-windows-gnu
```

### 配置 Cargo 链接器

创建 `packages/desktop/src-tauri/.cargo/config.toml`：

```toml
[target.x86_64-pc-windows-gnu]
linker = "x86_64-w64-mingw32-gcc"
```

### 放置 sidecar 二进制

Tauri sidecar 的命名约定是 `opencode-cli-{rust-target}[.exe]`。

```bash
mkdir -p packages/desktop/src-tauri/sidecars
cp packages/opencode/dist/opencode-windows-x64/bin/opencode.exe \
   packages/desktop/src-tauri/sidecars/opencode-cli-x86_64-pc-windows-gnu.exe
```

### 编译桌面应用

GNU 工具链下 Tauri CLI 的打包器只暴露 Linux 格式（deb/rpm/appimage），必须使用 `--no-bundle`：

```bash
cd packages/desktop
RUST_TARGET=x86_64-pc-windows-gnu bunx @tauri-apps/cli build \
  --target x86_64-pc-windows-gnu --no-bundle \
  --config tauri.prod.conf.json
```

产物位于 `packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release/`，包括：

- `OpenCode.exe` -- 主程序
- `WebView2Loader.dll` -- GNU 工具链编译时自动生成，运行时必须与主程序放在同一目录

### 生成 NSIS 安装包

GNU 方案需要手动调用 `makensis` 打包。前提是先通过方案 B 执行一次构建，生成 Tauri 的 NSIS 模板脚本，然后将其适配给 GNU 构建产物。

#### 1. 获取 NSIS 模板

先用方案 B 执行一次完整构建（参考下方方案 B 章节），Tauri 会在以下路径生成 NSIS 脚本：

```
packages/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/nsis/x64/
├── installer.nsi
├── utils.nsh
├── FileAssociation.nsh
└── English.nsh
```

#### 2. 适配脚本给 GNU 构建

将模板复制到 GNU 构建目录并替换路径：

```bash
MSVC_NSI=packages/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/nsis/x64
GNU_NSI=packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release/nsis/x64

mkdir -p "$GNU_NSI"

# 复制辅助脚本（无需修改）
cp "$MSVC_NSI/utils.nsh" "$MSVC_NSI/FileAssociation.nsh" "$MSVC_NSI/English.nsh" "$GNU_NSI/"

# 复制主脚本并替换路径
sed -e 's|x86_64-pc-windows-msvc|x86_64-pc-windows-gnu|g' \
    -e 's|!define OUTFILE "nsis-output.exe"|; OUTFILE defined via command line|' \
    "$MSVC_NSI/installer.nsi" > "$GNU_NSI/installer.nsi"
```

#### 3. 运行 makensis

```bash
OUTDIR=packages/desktop/src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis
mkdir -p "$OUTDIR"

makensis -INPUTCHARSET UTF8 \
  "-DOUTFILE=$OUTDIR/OpenCode_1.1.53_x64-setup.exe" \
  "$GNU_NSI/installer.nsi"
```

安装包产出在 `$OUTDIR/`。

---

## 方案 B：MSVC 工具链 + cargo-xwin（Tauri 原生打包）

通过 `cargo-xwin` 自动获取 Windows SDK 和 MSVC CRT，Tauri CLI 直接生成 NSIS 安装包。

### 安装系统依赖

```bash
sudo apt-get update
sudo apt-get install -y llvm lld clang nsis
```

### 安装 cargo-xwin

```bash
cargo install --locked cargo-xwin
```

### 添加 Rust 目标

```bash
rustup target add x86_64-pc-windows-msvc
```

### 放置 sidecar 二进制

```bash
mkdir -p packages/desktop/src-tauri/sidecars
cp packages/opencode/dist/opencode-windows-x64/bin/opencode.exe \
   packages/desktop/src-tauri/sidecars/opencode-cli-x86_64-pc-windows-msvc.exe
```

### 编译桌面应用并生成安装包

```bash
cd packages/desktop
RUST_TARGET=x86_64-pc-windows-msvc bunx @tauri-apps/cli build \
  --runner cargo-xwin \
  --target x86_64-pc-windows-msvc \
  --no-sign \
  --config tauri.prod.conf.json \
  --config '{"bundle":{"targets":["nsis"]}}'
```

产物位于 `packages/desktop/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/`。

---

## 注意事项

- `windows` crate（Win32 API）同时支持 MSVC 和 GNU 目标，不需要修改源码。`#[cfg(windows)]` 条件编译块（如 `job_object.rs`、窗口自定义）在从 Linux 构建时会被正确编译。
- `.cargo/config.toml` 是方案 A 专用的交叉编译配置，方案 B 不需要。两者都不需要提交到主分支。
- GNU 工具链编译时会在 release 目录生成 `WebView2Loader.dll`，安装包和手动部署时必须将该 DLL 与 `OpenCode.exe` 放在同一目录，否则运行时会提示缺少该文件。MSVC 方案的 Tauri 打包器会自动处理。
- 代码签名默认仅在 Windows 主机上支持。可以通过 `bundler > windows > sign_command` 配置自定义签名命令（如 `osslsigncode`），否则使用 `--no-sign` 跳过。
- Tauri 自动更新器的包类型标记在交叉编译时会出现警告（`Wrong package type nsis for platform Linux`），这不影响安装包的生成和使用，但自动更新功能可能受影响。
- MSI（`.msi`）安装包无法在 Linux 上生成，Tauri 的 WiX 打包器限定了 Windows 主机。
- `cargo-xwin` 首次运行时会下载 Windows SDK（约 500MB），后续构建会使用缓存。
- 方案 A 的 NSIS 打包依赖方案 B 首次生成的模板脚本。如果只使用方案 A，可以将模板脚本保存到版本控制中复用。

---

## Docker 一键构建

提供两个 Dockerfile，可在任意 Linux 机器上一键构建 Windows 安装包，无需手动配置环境。两者均使用 `tauri.prod.conf.json` 构建正式版。

### 方案 A（GNU 工具链）

```bash
docker build -f packages/containers/tauri-windows-gnu/Dockerfile \
  --target output -o output-gnu .
```

### 方案 B（MSVC 工具链）

```bash
docker build -f packages/containers/tauri-windows-msvc/Dockerfile \
  --target output -o output-msvc .
```

两者都会将产物导出到本地目录，结构如下：

```
output-{gnu,msvc}/
  OpenCode.exe          # Tauri 桌面应用主程序
  opencode-cli.exe      # CLI sidecar 二进制
  nsis/
    *.exe               # NSIS 安装包
```

Dockerfile 位于 `packages/containers/tauri-windows-gnu/` 和 `packages/containers/tauri-windows-msvc/`。
