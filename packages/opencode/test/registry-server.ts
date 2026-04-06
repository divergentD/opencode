import { serve } from "bun"
import path from "path"
import fs from "fs/promises"

const PORT = 8765
const AGENTS_DIR = path.join(import.meta.dir, "test-agents")

// 确保测试 agents 目录存在
await fs.mkdir(AGENTS_DIR, { recursive: true })

// 示例 Agent Manifest
const sampleAgents: Record<string, any> = {
  "security-audit": {
    manifestVersion: "1.0",
    id: "security-audit",
    version: "1.0.0",
    name: "Security Audit Agent",
    description: "Specialized agent for security code review and vulnerability detection",
    author: "OpenCode Team",
    license: "MIT",
    tags: ["security", "audit", "review", "vulnerability"],
    entry: {
      type: "markdown",
      path: "./agent.md",
    },
    execution: {
      mode: "local",
    },
  },
  "code-reviewer": {
    manifestVersion: "1.0",
    id: "code-reviewer",
    version: "1.0.0",
    name: "Code Reviewer",
    description: "Reviews code for best practices, performance, and maintainability",
    author: "OpenCode Team",
    license: "MIT",
    tags: ["review", "best-practices", "performance"],
    entry: {
      type: "markdown",
      path: "./agent.md",
    },
    execution: {
      mode: "local",
    },
  },
  "documentation-writer": {
    manifestVersion: "1.0",
    id: "documentation-writer",
    version: "1.0.0",
    name: "Documentation Writer",
    description: "Generates comprehensive documentation for codebases",
    author: "OpenCode Team",
    license: "MIT",
    tags: ["docs", "documentation", "writing"],
    entry: {
      type: "markdown",
      path: "./agent.md",
    },
    execution: {
      mode: "docker",
      docker: {
        image: "opencode/subagent:latest",
      },
    },
  },
}

// 创建测试 agent 包
async function createAgentPackage(agentId: string) {
  const agentDir = path.join(AGENTS_DIR, agentId)
  await fs.mkdir(agentDir, { recursive: true })

  const manifest = sampleAgents[agentId]

  // 写入 manifest
  await fs.writeFile(path.join(agentDir, "agent.json"), JSON.stringify(manifest, null, 2))

  // 创建 agent markdown
  const agentMarkdown = `---
name: ${manifest.name}
description: ${manifest.description}
mode: subagent
---

# ${manifest.name}

You are a specialized agent for: ${manifest.description}

## Capabilities

${manifest.tags.map((tag: string) => `- ${tag}`).join("\n")}

## Instructions

When called, focus on your specific domain and provide expert-level assistance.
Be thorough and provide actionable recommendations.

## Response Format

1. Analyze the input carefully
2. Provide detailed findings
3. Give specific recommendations with examples
4. Summarize key takeaways
`

  await fs.writeFile(path.join(agentDir, "agent.md"), agentMarkdown)

  // 创建 tarball
  const { exec } = await import("child_process")
  const { promisify } = await import("util")
  const execAsync = promisify(exec)

  const tarballPath = path.join(AGENTS_DIR, `${agentId}-1.0.0.tgz`)
  await execAsync(`tar -czf "${tarballPath}" -C "${agentDir}" .`)

  return tarballPath
}

// 初始化测试 agents
console.log("🚀 Initializing test agents...")
for (const agentId of Object.keys(sampleAgents)) {
  await createAgentPackage(agentId)
  console.log(`  ✓ Created ${agentId}`)
}

// 启动服务器
const server = serve({
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url)
    const pathname = url.pathname

    console.log(`[${new Date().toISOString()}] ${request.method} ${pathname}`)

    // CORS 头
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json",
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { headers })
    }

    // 列出所有 agents
    if (pathname === "/agents") {
      const agents = Object.values(sampleAgents).map((m) => ({
        id: m.id,
        name: m.name,
        version: m.version,
        description: m.description,
        tags: m.tags,
      }))

      return new Response(JSON.stringify(agents), { headers })
    }

    // 获取特定 agent manifest
    const agentMatch = pathname.match(/^\/agents\/([^\/]+)$/)
    if (agentMatch) {
      const agentId = agentMatch[1]
      const manifest = sampleAgents[agentId]

      if (!manifest) {
        return new Response(JSON.stringify({ error: "Agent not found" }), { status: 404, headers })
      }

      return new Response(JSON.stringify(manifest), { headers })
    }

    // 下载 agent 包
    const downloadMatch = pathname.match(/^\/agents\/([^\/]+)\/([^\/]+)$/)
    if (downloadMatch) {
      const agentId = downloadMatch[1]
      const version = downloadMatch[2]

      const tarballPath = path.join(AGENTS_DIR, `${agentId}-${version}.tgz`)

      try {
        const tarball = await fs.readFile(tarballPath)
        return new Response(new Uint8Array(tarball), {
          headers: {
            "Content-Type": "application/gzip",
            "Content-Disposition": `attachment; filename="${agentId}-${version}.tgz"`,
          },
        })
      } catch {
        return new Response(JSON.stringify({ error: "Package not found" }), { status: 404, headers })
      }
    }

    // 健康检查
    if (pathname === "/health") {
      return new Response(JSON.stringify({ status: "ok", agents: Object.keys(sampleAgents) }), { headers })
    }

    return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers })
  },
})

console.log(`\n✅ Agent Registry Server running at http://localhost:${PORT}`)
console.log(`\nAvailable endpoints:`)
console.log(`  GET  http://localhost:${PORT}/health              - Health check`)
console.log(`  GET  http://localhost:${PORT}/agents              - List all agents`)
console.log(`  GET  http://localhost:${PORT}/agents/:id          - Get agent manifest`)
console.log(`  GET  http://localhost:${PORT}/agents/:id/:version - Download agent package`)
console.log(`\nAvailable agents:`)
for (const agentId of Object.keys(sampleAgents)) {
  console.log(`  - ${agentId}`)
}
console.log(`\nPress Ctrl+C to stop\n`)
