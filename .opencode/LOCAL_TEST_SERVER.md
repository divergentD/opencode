# 本地测试服务器使用指南

## 启动测试服务器

```bash
cd /Users/zhouxinyu/workspace/opencode/packages/opencode
bun test/registry-server.ts
```

服务器将在 http://localhost:8765 启动

## API 端点

### 1. 健康检查

```bash
curl http://localhost:8765/health
```

### 2. 列出所有 Agents

```bash
curl http://localhost:8765/agents
```

### 3. 获取 Agent Manifest

```bash
curl http://localhost:8765/agents/security-audit
```

### 4. 下载 Agent 包

```bash
curl -O http://localhost:8765/agents/security-audit/1.0.0
```

## 测试远程 Agent 加载

### 步骤 1: 启动服务器

```bash
bun test/registry-server.ts
```

### 步骤 2: 配置 OpenCode 使用本地 Registry

编辑 `~/.opencode/config.json`:

```json
{
  "agentRegistry": {
    "url": "http://localhost:8765"
  }
}
```

### 步骤 3: 测试动态加载

在 OpenCode 对话中:

```
@security-audit 请审查这段代码的安全性
```

观察日志输出:

- 应该看到 "lazy loading remote agent" 日志
- Agent 会被自动下载并执行

## 可用的测试 Agents

1. **security-audit** - 安全审计 Agent
2. **code-reviewer** - 代码审查 Agent
3. **documentation-writer** - 文档编写 Agent

## 测试文件位置

- 服务器: `packages/opencode/test/registry-server.ts`
- Agent 包: `packages/opencode/test/test-agents/`
- 测试配置: `.opencode/test-config.json`

## 自定义 Agent

要添加新的测试 Agent，编辑 `registry-server.ts` 中的 `sampleAgents` 对象:

```typescript
const sampleAgents: Record<string, any> = {
  "my-custom-agent": {
    manifestVersion: "1.0",
    id: "my-custom-agent",
    version: "1.0.0",
    name: "My Custom Agent",
    description: "Does something special",
    // ...
  },
}
```

重启服务器后即可使用。
