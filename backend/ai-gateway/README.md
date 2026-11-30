# AI Gateway（magpie-lite vendored）

本目录是 [magpie-lite](https://github.com/yetone/magpie) 的 Rust 网关源码 vendored 副本，作为平台统一模型供应商网关使用。包含 `core`、`router`、`gateway`、`store`、`cli` 五个 crate；未复制 React console（`crates/app`）。

## 功能简介

- 支持 OpenAI Chat Completions、OpenAI Responses、Anthropic Messages、Gemini generateContent 四种客户端协议，并通过内部 IR 互相翻译。
- 支持流式 SSE、工具调用、推理内容、图像输入、上游搜索结果等跨协议传递。
- 通过 `config.toml` 管理多个模型供应商、多 API key、多路由组、故障转移、亲和性调度。
- 使用本地 SQLite（`magpie.db`）保存请求历史与亲和性，不依赖 PostgreSQL/Redis。
- 管理 HTTP 接口：`/stats`、`/config`；健康检查：`/health`。

## 端口与启动

平台要求网关监听 `127.0.0.1:8090`。启动命令：

```powershell
.\target\debug\magpie-lite.exe serve --host 127.0.0.1 --port 8090
```

生产版本：

```powershell
.\target\release\magpie-lite.exe serve --host 127.0.0.1 --port 8090
```

也可在 `config.toml` 设置 `port = 8090`，但项目部署统一使用 CLI 参数，避免依赖本机配置文件内容。`--host` 默认 `127.0.0.1`，`--port` 未指定时使用 `config.toml` 的 `port`（默认 `3426`）。

## 配置方式

默认配置文件位置由系统目录决定；可显式指定：

```powershell
.\target\debug\magpie-lite.exe --config D:\data\magpie-lite\config.toml serve --host 127.0.0.1 --port 8090
```

添加 provider 示例：

```powershell
.\target\debug\magpie-lite.exe provider add deepseek `
  --base-url https://api.deepseek.com/v1 `
  --api-key sk-one --api-key sk-two `
  --models deepseek-chat deepseek-reasoner
```

首次初始化会生成 `config.toml`，其中 `token` 字段是本地网关访问令牌；请求需使用 `Authorization: Bearer <token>`。provider API key 会保存在本地 secrets 存储中。

## 与原实现的差异

- 移除旧的自定义端点 `/v1/chat/stream`，改用标准 OpenAI 端点 `/v1/chat/completions`。
- 移除 `MASTER_API_KEY`/`REDIS_ADDR`/PostgreSQL 迁移等旧配置；鉴权改为 magpie-lite 的本地 Bearer token。
- 管理接口改为 `/stats`、`/config`；健康检查保留 `/health`（无需鉴权）。
- 使用本地 SQLite 与 TOML 配置，不再包含租户、配额、限流等旧业务模块。

## 构建与测试

```powershell
cargo build
cargo test
cargo fmt --all -- --check
```
