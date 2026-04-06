import { Effect, Layer, ServiceMap } from "effect"
import { DockerExecution } from "./docker-schema"
import { Log } from "../util/log"
import { spawn, exec } from "child_process"
import { promisify } from "util"

const execAsync = promisify(exec)
const log = Log.create({ service: "docker-executor" })

export namespace DockerExecutor {
  export interface Interface {
    readonly run: (
      image: string,
      command: string[],
      config: DockerExecution.Config,
    ) => Effect.Effect<DockerExecution.ExecutionResult, Error>
    readonly pull: (image: string) => Effect.Effect<void, Error>
    readonly build: (context: string, dockerfile?: string, tag?: string) => Effect.Effect<string, Error>
    readonly stop: (containerId: string) => Effect.Effect<void, Error>
    readonly isAvailable: () => Effect.Effect<boolean, never>
  }

  export class Service extends ServiceMap.Service<Service, Interface>()("@opencode/DockerExecutor") {}

  export const layer = Layer.effect(
    Service,
    Effect.gen(function* () {
      const isAvailable = Effect.fn("DockerExecutor.isAvailable")(function* () {
        try {
          yield* Effect.promise(() => execAsync("docker --version"))
          return true
        } catch {
          return false
        }
      })

      const pull = Effect.fn("DockerExecutor.pull")(function* (image: string) {
        log.info("pulling docker image", { image })
        yield* Effect.promise(() => execAsync(`docker pull ${image}`))
      })

      const build = Effect.fn("DockerExecutor.build")(function* (context: string, dockerfile?: string, tag?: string) {
        log.info("building docker image", { context, dockerfile, tag })
        const args = ["docker", "build", context]
        if (dockerfile) args.push("-f", dockerfile)
        if (tag) args.push("-t", tag)

        yield* Effect.promise(() => execAsync(args.join(" ")))
        return tag ?? "latest"
      })

      const run = Effect.fn("DockerExecutor.run")(function* (
        image: string,
        command: string[],
        config: DockerExecution.Config,
      ) {
        const available = yield* isAvailable()
        if (!available) {
          return yield* Effect.fail(new Error("Docker is not available"))
        }

        log.info("running container", { image, command: command.join(" ") })

        const containerName = `opencode-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`

        const args = ["docker", "run", "--rm", "--name", containerName, "--network", config.network]

        if (config.security?.privileged) {
          args.push("--privileged")
        } else {
          args.push("--security-opt", "no-new-privileges:true")
          if (config.security?.readOnlyRoot) args.push("--read-only")
        }

        if (config.security?.user) {
          args.push("--user", config.security.user)
        }

        args.push("--memory", config.resources?.memory ?? "2g")
        args.push("--cpus", String(config.resources?.cpus ?? 2))

        const timeout = config.resources?.timeout
        if (timeout && timeout > 0) {
          args.push("--stop-timeout", String(timeout))
        }

        if (config.resources?.pids) {
          args.push("--pids-limit", String(config.resources.pids))
        }

        for (const vol of config.volumes ?? []) {
          const hostPath = vol.host.replace("${workspace}", process.cwd())
          args.push("-v", `${hostPath}:${vol.container}:${vol.mode}`)
        }

        if (config.env) {
          for (const [k, v] of Object.entries(config.env)) {
            args.push("-e", `${k}=${v}`)
          }
        }

        if (config.dns && config.dns.length > 0) {
          for (const dns of config.dns) {
            args.push("--dns", dns)
          }
        }

        args.push(image)
        args.push(...command)

        const startTime = Date.now()

        const result = yield* Effect.promise(
          () =>
            new Promise<DockerExecution.ExecutionResult>((resolve, reject) => {
              const child = spawn(args[0], args.slice(1), {
                stdio: ["pipe", "pipe", "pipe"],
              })

              let stdout = ""
              let stderr = ""

              child.stdout?.on("data", (data) => {
                stdout += data.toString()
              })

              child.stderr?.on("data", (data) => {
                stderr += data.toString()
              })

              child.on("close", (code) => {
                const duration = Date.now() - startTime
                resolve({
                  success: code === 0,
                  exitCode: code ?? -1,
                  stdout,
                  stderr,
                  duration,
                })
              })

              child.on("error", (err) => {
                reject(err)
              })
            }),
        )

        return result
      })

      const stop = Effect.fn("DockerExecutor.stop")(function* (containerId: string) {
        log.info("stopping container", { containerId })
        yield* Effect.promise(() => execAsync(`docker stop ${containerId}`))
      })

      return Service.of({
        run,
        pull,
        build,
        stop,
        isAvailable,
      })
    }),
  )
}
