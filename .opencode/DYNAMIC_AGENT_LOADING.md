# 动态 SubAgent 加载架构

## 概述

实现了在 LLM 循环中**动态发现和加载**远程 SubAgent，而不是仅在启动时加载。

## 架构变化

### 1. 修改 `Agent.get()` 支持懒加载

**文件**: `packages/opencode/src/agent/agent.ts`

```typescript
const get = Effect.fnUntraced(function* (agentId: string) {
  // 1. 检查本地缓存
  if (agents[agentId]) {
    return agents[agentId]
  }

  // 2. 尝试从远程 Registry 获取
  const response = yield* Effect.promise(() =>
    fetch(`https://registry.opencode.ai/agents/${agentId}`)
  )

  if (!response.ok) {
    return undefined
  }

  // 3. 解析 Manifest
  const manifest = yield* Effect.promise(() => response.json())

  // 4. 懒加载 Agent
  const loaded = yield* remoteLoader.load({
    source: {
      type: "url",
      url: `${registryUrl}/agents/${manifest.id}/${manifest.version}`,
    },
    autoUpdate: "patch",
  })

  // 5. 添加到本地缓存
  if (loaded) {
    agents[agentId] = {
      name: agentId,
      description: loaded.manifest.description,
      mode: ...,
      native: false,
      permission: ...,
      options: {},
    }
    return agents[agentId]
  }

  return undefined
})
```

### 2. 简化的 `task.ts`

**文件**: `packages/opencode/src/tool/task.ts`

```typescript
async execute(params, ctx) {
  // 直接调用 Agent.get() - 它会自动处理懒加载
  const agent = await Agent.get(params.subagent_type)

  if (!agent) {
    throw new Error(`Unknown agent type: ${params.subagent_type}`)
  }

  // 继续执行...
}
```

## 工作流程

### 场景 1: 调用已知 Agent

```
LLM -> task(subagent_type="general")
  -> Agent.get("general")
  -> 返回本地缓存的 Agent
  -> 正常执行
```

### 场景 2: 动态发现远程 Agent (NEW)

```
LLM -> task(subagent_type="security-audit")
  -> Agent.get("security-audit")
  -> 本地不存在
  -> 查询 registry: GET https://registry.opencode.ai/agents/security-audit
  -> 下载 Agent
  -> 缓存到本地
  -> 返回 Agent
  -> 正常执行
```

## 关键特性

### 1. 透明懒加载

- task.ts 不需要知道远程加载的存在
- 对 LLM 完全透明

### 2. 自动缓存

- 加载后的 Agent 缓存在内存中
- 后续调用直接使用缓存

### 3. 错误处理

- Registry 不可用时返回 undefined
- 下载失败时返回 undefined
- 优雅降级

### 4. 权限继承

- 动态加载的 Agent 继承默认权限配置
- 与用户配置的权限合并

## 配置示例

### 用户配置远程 Agent

```json
{
  "agents": {
    "security-audit": {
      "source": {
        "type": "npm",
        "package": "@opencode-ai/agent-security",
        "version": "^1.0.0"
      }
    }
  }
}
```

### 动态发现（无需配置）

```
LLM: @security-audit 请审查这段代码的安全性

系统:
  1. Agent.get("security-audit") -> 未找到
  2. 查询 registry -> 找到
  3. 下载并加载
  4. 执行 security-audit agent
```

## 下一步优化

1. **Registry 发现**: Agent.list() 可以扩展为从 registry 获取可用 agents 列表
2. **版本管理**: 支持检查更新和自动更新
3. **离线模式**: 支持完全离线运行，使用本地缓存
4. **并行加载**: 支持批量预加载常用 agents

## 测试

### 测试动态加载

```bash
# 1. 确保本地没有 security-audit agent
opencode agent list | grep security-audit  # 应该为空

# 2. 在对话中调用
@security-audit 请审查当前项目的安全漏洞

# 3. 观察日志
# 应该看到 "lazy loading remote agent" 日志

# 4. 验证已加载
opencode agent list | grep security-audit  # 现在应该显示
```

## 总结

✅ **实现了真正的动态 SubAgent 加载**

- 无需启动时配置
- LLM 调用时自动发现和加载
- 对现有代码透明

✅ **架构优势**

- 解耦：task.ts 不需要知道远程加载
- 可扩展：易于添加新的 registry 源
- 容错：registry 不可用时优雅降级
