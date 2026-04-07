# Remote Agent Configuration Examples

## NPM Registry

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

## Direct URL

```json
{
  "agents": {
    "custom-agent": {
      "source": {
        "type": "url",
        "url": "https://example.com/agents/custom-agent-1.0.0.tgz"
      }
    }
  }
}
```

## GitHub Repository

```json
{
  "agents": {
    "experimental": {
      "source": {
        "type": "github",
        "owner": "opencode-ai",
        "repo": "agents",
        "path": "experimental",
        "ref": "main"
      }
    }
  }
}
```

## With Verification

```json
{
  "agents": {
    "production-agent": {
      "source": {
        "type": "npm",
        "package": "@company/agent",
        "version": "1.2.3"
      },
      "verify": {
        "enabled": true,
        "sigstore": true
      }
    }
  }
}
```

## Agent Manifest Format

```json
{
  "manifestVersion": "1.0",
  "id": "security-audit",
  "version": "1.0.0",
  "name": "Security Audit Agent",
  "description": "Specialized agent for security code review",
  "author": "OpenCode Team",
  "license": "MIT",
  "entry": {
    "type": "markdown",
    "path": "./agent.md"
  },
  "execution": {
    "mode": "local"
  }
}
```
