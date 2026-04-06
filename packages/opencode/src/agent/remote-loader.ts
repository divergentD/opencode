import { Effect, Layer, ServiceMap } from "effect"
import { RemoteAgent } from "./remote-schema"
import { Global } from "../global"
import path from "path"
import { Filesystem } from "../util/filesystem"
import { Log } from "../util/log"

const log = Log.create({ service: "remote-agent-loader" })

export namespace RemoteAgentLoader {
  export interface Interface {
    readonly load: (config: RemoteAgent.Config) => Effect.Effect<RemoteAgent.CachedAgent, Error>
    readonly resolve: (id: string, version?: string) => Effect.Effect<RemoteAgent.CachedAgent | undefined, never>
    readonly cacheDir: () => Effect.Effect<string, never>
  }

  export class Service extends ServiceMap.Service<Service, Interface>()("@opencode/RemoteAgentLoader") {}

  export const layer = Layer.effect(
    Service,
    Effect.gen(function* () {
      const cacheRoot = path.join(Global.Path.data, "agents", "remote")

      const ensureCacheDir = Effect.fn("RemoteAgentLoader.ensureCacheDir")(function* () {
        yield* Effect.promise(() => Filesystem.write(path.join(cacheRoot, ".keep"), ""))
        return cacheRoot
      })

      const loadFromUrl = Effect.fn("RemoteAgentLoader.loadFromUrl")(function* (source: RemoteAgent.UrlSource) {
        const dir = yield* ensureCacheDir()
        const agentDir = path.join(dir, `url_${Buffer.from(source.url).toString("base64url")}`)

        yield* Effect.promise(() => Filesystem.write(path.join(agentDir, ".keep"), ""))

        log.info("fetching agent from URL", { url: source.url })

        const response = yield* Effect.promise(() => fetch(source.url))
        if (!response.ok) {
          return yield* Effect.fail(new Error(`Failed to fetch agent: ${response.status} ${response.statusText}`))
        }

        const tarballPath = path.join(agentDir, "agent.tgz")
        const buffer = yield* Effect.promise(() => response.arrayBuffer())
        yield* Effect.promise(() => Filesystem.write(tarballPath, Buffer.from(buffer)))

        yield* Effect.promise(() => extractTarball(tarballPath, agentDir))

        const manifestPath = path.join(agentDir, "agent.json")
        const manifestExists = yield* Effect.promise(() => Filesystem.exists(manifestPath))
        if (!manifestExists) {
          return yield* Effect.fail(new Error("Agent manifest not found in package"))
        }

        const manifestContent = yield* Effect.promise(() => Filesystem.readText(manifestPath))
        const manifest = JSON.parse(manifestContent)
        const parsed = RemoteAgent.Manifest.safeParse(manifest)
        if (!parsed.success) {
          return yield* Effect.fail(new Error(`Invalid agent manifest: ${parsed.error.message}`))
        }

        const cached: RemoteAgent.CachedAgent = {
          id: parsed.data.id,
          version: parsed.data.version,
          source,
          manifest: parsed.data,
          localPath: agentDir,
          cachedAt: Date.now(),
          verified: false,
        }

        yield* Effect.promise(() => saveCachedAgent(cached, agentDir))

        return cached
      })

      const loadFromNpm = Effect.fn("RemoteAgentLoader.loadFromNpm")(function* (source: RemoteAgent.NpmSource) {
        const dir = yield* ensureCacheDir()
        const agentDir = path.join(dir, `npm_${source.package.replace(/[@\/]/g, "_")}_${source.version ?? "latest"}`)

        yield* Effect.promise(() => Filesystem.write(path.join(agentDir, ".keep"), ""))

        log.info("fetching agent from NPM", { package: source.package, version: source.version })

        const registry = source.registry ?? "https://registry.npmjs.org"
        const pkgUrl = `${registry}/${source.package.replace("/", "%2F")}`

        const pkgResponse = yield* Effect.promise(() => fetch(pkgUrl))
        if (!pkgResponse.ok) {
          return yield* Effect.fail(new Error(`Failed to fetch package info: ${pkgResponse.status}`))
        }

        const pkgInfo = (yield* Effect.promise(() => pkgResponse.json())) as {
          versions: Record<string, unknown>
          "dist-tags": Record<string, string>
        }

        const version = source.version ?? pkgInfo["dist-tags"].latest
        const versionInfo = pkgInfo.versions[version] as { dist?: { tarball?: string } } | undefined
        if (!versionInfo?.dist?.tarball) {
          return yield* Effect.fail(new Error(`Version ${version} not found`))
        }

        const tarballUrl = versionInfo.dist.tarball
        const tarballResponse = yield* Effect.promise(() => fetch(tarballUrl))
        if (!tarballResponse.ok) {
          return yield* Effect.fail(new Error(`Failed to fetch tarball: ${tarballResponse.status}`))
        }

        const tarballPath = path.join(agentDir, "agent.tgz")
        const buffer = yield* Effect.promise(() => tarballResponse.arrayBuffer())
        yield* Effect.promise(() => Filesystem.write(tarballPath, Buffer.from(buffer)))

        yield* Effect.promise(() => extractTarball(tarballPath, agentDir))

        const manifestPath = path.join(agentDir, "package", "agent.json")
        const manifestExists = yield* Effect.promise(() => Filesystem.exists(manifestPath))
        if (!manifestExists) {
          return yield* Effect.fail(new Error("Agent manifest not found in package"))
        }

        const manifestContent = yield* Effect.promise(() => Filesystem.readText(manifestPath))
        const manifest = JSON.parse(manifestContent)
        const parsed = RemoteAgent.Manifest.safeParse(manifest)
        if (!parsed.success) {
          return yield* Effect.fail(new Error(`Invalid agent manifest: ${parsed.error.message}`))
        }

        const cached: RemoteAgent.CachedAgent = {
          id: parsed.data.id,
          version: parsed.data.version,
          source,
          manifest: parsed.data,
          localPath: agentDir,
          cachedAt: Date.now(),
          verified: false,
        }

        yield* Effect.promise(() => saveCachedAgent(cached, agentDir))

        return cached
      })

      const load = Effect.fn("RemoteAgentLoader.load")(function* (config: RemoteAgent.Config) {
        switch (config.source.type) {
          case "url":
            return yield* loadFromUrl(config.source)
          case "npm":
            return yield* loadFromNpm(config.source)
          case "github":
            return yield* Effect.fail(new Error("GitHub source not yet implemented"))
        }
      })

      const resolve = Effect.fn("RemoteAgentLoader.resolve")(function* (id: string, version?: string) {
        const dir = yield* ensureCacheDir()
        const cachedPath = path.join(dir, `${id}_cache.json`)

        const exists = yield* Effect.promise(() => Filesystem.exists(cachedPath))
        if (!exists) return undefined

        const content = yield* Effect.promise(() => Filesystem.readText(cachedPath))
        const cached = JSON.parse(content) as RemoteAgent.CachedAgent

        if (version && cached.version !== version) return undefined

        return cached
      })

      const cacheDir = Effect.fn("RemoteAgentLoader.cacheDir")(function* () {
        return yield* ensureCacheDir()
      })

      return Service.of({
        load,
        resolve,
        cacheDir,
      })
    }),
  )

  async function extractTarball(tarballPath: string, destDir: string): Promise<void> {
    const { exec } = await import("child_process")
    const { promisify } = await import("util")
    const execAsync = promisify(exec)

    await execAsync(`tar -xzf "${tarballPath}" -C "${destDir}"`)
  }

  async function saveCachedAgent(cached: RemoteAgent.CachedAgent, dir: string): Promise<void> {
    const cachePath = path.join(dir, "_cache.json")
    await Filesystem.write(cachePath, JSON.stringify(cached, null, 2))
  }
}
