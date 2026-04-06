import { Effect, Layer, ServiceMap } from "effect"
import { DockerExecution } from "./docker-schema"
import { DockerExecutor } from "./docker"
import { Log } from "../util/log"
import path from "path"

const log = Log.create({ service: "subagent-runner" })

export interface SubAgentOptions {
  agent: string
  prompt: string
  workingDir?: string
  env?: Record<string, string>
  timeout?: number
}

export namespace SubAgentRunner {
  export interface Interface {
    readonly run: (options: SubAgentOptions) => Effect.Effect<string, Error>
    readonly runInDocker: (
      options: SubAgentOptions,
      dockerConfig: DockerExecution.Config,
    ) => Effect.Effect<string, Error>
    readonly runLocal: (options: SubAgentOptions) => Effect.Effect<string, Error>
  }

  export class Service extends ServiceMap.Service<Service, Interface>()("@opencode/SubAgentRunner") {}

  export const layer = Layer.effect(
    Service,
    Effect.gen(function* () {
      const docker = yield* DockerExecutor.Service

      const runLocal = Effect.fn("SubAgentRunner.runLocal")(function* (options: SubAgentOptions) {
        log.info("running subagent locally", { agent: options.agent })

        const { spawn } = yield* Effect.promise(() => import("child_process"))

        return yield* Effect.promise(
          () =>
            new Promise<string>((resolve, reject) => {
              const child = spawn("opencode", ["run", options.agent, options.prompt], {
                cwd: options.workingDir ?? process.cwd(),
                env: { ...process.env, ...options.env },
                stdio: ["pipe", "pipe", "pipe"],
              })

              let output = ""

              child.stdout?.on("data", (data) => {
                output += data.toString()
              })

              child.stderr?.on("data", (data) => {
                output += data.toString()
              })

              const timeout = setTimeout(
                () => {
                  child.kill()
                  reject(new Error("SubAgent timeout"))
                },
                (options.timeout ?? 300) * 1000,
              )

              child.on("close", (code) => {
                clearTimeout(timeout)
                if (code === 0) {
                  resolve(output)
                } else {
                  reject(new Error(`SubAgent exited with code ${code}: ${output}`))
                }
              })

              child.on("error", (err) => {
                clearTimeout(timeout)
                reject(err)
              })
            }),
        )
      })

      const runInDocker = Effect.fn("SubAgentRunner.runInDocker")(function* (
        options: SubAgentOptions,
        dockerConfig: DockerExecution.Config,
      ) {
        log.info("running subagent in docker", { agent: options.agent, image: dockerConfig.image })

        const workspace = options.workingDir ?? process.cwd()

        const config: DockerExecution.Config = {
          ...dockerConfig,
          volumes: [{ host: workspace, container: "/workspace", mode: "rw" }, ...(dockerConfig.volumes ?? [])],
          env: {
            ...(dockerConfig.env ?? {}),
            ...options.env,
            OPENCODE_AGENT: options.agent,
          },
        }

        const result = yield* docker.run(dockerConfig.image, ["opencode", "run", options.agent, options.prompt], config)

        if (!result.success) {
          return yield* Effect.fail(new Error(`Docker execution failed: ${result.stderr || result.stdout}`))
        }

        return result.stdout
      })

      const run = Effect.fn("SubAgentRunner.run")(function* (options: SubAgentOptions) {
        const dockerAvailable = yield* docker.isAvailable()

        if (dockerAvailable) {
          const defaultConfig: DockerExecution.Config = {
            image: "opencode/subagent:latest",
            network: "none",
            volumes: [{ host: "${workspace}", container: "/workspace", mode: "rw" }],
            resources: {
              memory: "2g",
              cpus: 2,
              timeout: options.timeout ?? 300,
            },
            security: {
              privileged: false,
              user: "1000:1000",
              readOnlyRoot: true,
              noNewPrivileges: true,
            },
          }
          return yield* runInDocker(options, defaultConfig)
        }

        return yield* runLocal(options)
      })

      return Service.of({
        run,
        runLocal,
        runInDocker,
      })
    }),
  )
}
