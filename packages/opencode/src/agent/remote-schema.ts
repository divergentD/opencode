import z from "zod"

export namespace RemoteAgent {
  export const SourceType = z.enum(["npm", "url", "github"])
  export type SourceType = z.infer<typeof SourceType>

  export const NpmSource = z.object({
    type: z.literal("npm"),
    package: z.string().describe("NPM package name (e.g., @opencode-ai/agent-security)"),
    version: z.string().optional().describe("Semver version or tag (default: latest)"),
    registry: z.string().url().optional().describe("Custom NPM registry URL"),
  })
  export type NpmSource = z.infer<typeof NpmSource>

  export const UrlSource = z.object({
    type: z.literal("url"),
    url: z.string().url().describe("URL to agent package tarball or manifest"),
    version: z.string().optional().describe("Expected version for verification"),
  })
  export type UrlSource = z.infer<typeof UrlSource>

  export const GithubSource = z.object({
    type: z.literal("github"),
    owner: z.string().describe("Repository owner"),
    repo: z.string().describe("Repository name"),
    path: z.string().optional().describe("Path to agent within repo (default: /)"),
    ref: z.string().optional().describe("Git ref (branch/tag/commit, default: main)"),
  })
  export type GithubSource = z.infer<typeof GithubSource>

  export const Source = z.discriminatedUnion("type", [NpmSource, UrlSource, GithubSource])
  export type Source = z.infer<typeof Source>

  export const Verification = z.object({
    enabled: z.boolean().default(true).describe("Enable signature verification"),
    sigstore: z.boolean().default(true).describe("Use Sigstore for keyless signing verification"),
    publicKey: z.string().optional().describe("Optional GPG public key for verification"),
  })
  export type Verification = z.infer<typeof Verification>

  export const CachePolicy = z.object({
    ttl: z.number().int().positive().default(3600).describe("Cache TTL in seconds"),
    offline: z.boolean().default(true).describe("Allow using cached version when offline"),
  })
  export type CachePolicy = z.infer<typeof CachePolicy>

  export const AutoUpdatePolicy = z.enum(["never", "patch", "minor", "major"])
  export type AutoUpdatePolicy = z.infer<typeof AutoUpdatePolicy>

  export const Config = z.object({
    source: Source.describe("Source configuration for remote agent"),
    verify: Verification.optional().describe("Verification settings"),
    cache: CachePolicy.optional().describe("Cache policy"),
    autoUpdate: AutoUpdatePolicy.optional().default("patch").describe("Auto-update policy"),
    execution: z
      .object({
        mode: z.enum(["local", "docker"]).default("local"),
      })
      .optional(),
  })
  export type Config = z.infer<typeof Config>

  // Agent manifest as stored in registry/package
  export const Manifest = z.object({
    manifestVersion: z.literal("1.0"),
    id: z.string().describe("Unique agent identifier"),
    version: z.string().describe("Semver version"),
    name: z.string().describe("Human-readable name"),
    description: z.string().describe("Agent description"),
    author: z.string().optional(),
    license: z.string().optional(),
    tags: z.array(z.string()).optional(),
    entry: z.object({
      type: z.literal("markdown"),
      path: z.string().describe("Path to agent markdown file within package"),
    }),
    execution: z
      .object({
        mode: z.enum(["local", "docker"]).default("local"),
        docker: z
          .object({
            image: z.string().optional(),
          })
          .optional(),
      })
      .optional(),
    signatures: z
      .object({
        sigstore: z.string().optional().describe("Sigstore bundle signature"),
      })
      .optional(),
    dependencies: z
      .object({
        agents: z.array(z.string()).optional(),
        tools: z.array(z.string()).optional(),
      })
      .optional(),
  })
  export type Manifest = z.infer<typeof Manifest>

  export const CachedAgent = z.object({
    id: z.string(),
    version: z.string(),
    source: Source,
    manifest: Manifest,
    localPath: z.string().describe("Local filesystem path to cached agent"),
    cachedAt: z.number().describe("Timestamp when cached"),
    verified: z.boolean().describe("Whether signature was verified"),
  })
  export type CachedAgent = z.infer<typeof CachedAgent>
}
