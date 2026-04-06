import z from "zod"

export namespace DockerExecution {
  export const VolumeMount = z.object({
    host: z.string(),
    container: z.string(),
    mode: z.enum(["ro", "rw"]).default("rw"),
  })
  export type VolumeMount = z.infer<typeof VolumeMount>

  export const Resources = z.object({
    memory: z.string().default("2g"),
    cpus: z.number().default(2),
    timeout: z.number().default(300),
    pids: z.number().optional(),
  })
  export type Resources = z.infer<typeof Resources>

  export const Security = z.object({
    privileged: z.boolean().default(false),
    user: z.string().default("1000:1000"),
    readOnlyRoot: z.boolean().default(true),
    noNewPrivileges: z.boolean().default(true),
  })
  export type Security = z.infer<typeof Security>

  export const Config = z.object({
    image: z.string().default("opencode/subagent:latest"),
    build: z
      .object({
        context: z.string().optional(),
        dockerfile: z.string().optional(),
      })
      .optional(),
    volumes: z.array(VolumeMount).optional(),
    env: z.record(z.string(), z.string()).optional(),
    secrets: z.array(z.string()).optional(),
    network: z.enum(["none", "bridge", "host"]).default("bridge"),
    dns: z.array(z.string()).optional(),
    resources: Resources.optional(),
    security: Security.optional(),
  })
  export type Config = z.infer<typeof Config>

  export const ContainerInfo = z.object({
    id: z.string(),
    name: z.string(),
    status: z.enum(["running", "exited", "error"]),
    exitCode: z.number().optional(),
    pid: z.number().optional(),
  })
  export type ContainerInfo = z.infer<typeof ContainerInfo>

  export const ExecutionResult = z.object({
    success: z.boolean(),
    exitCode: z.number(),
    stdout: z.string(),
    stderr: z.string(),
    duration: z.number(),
  })
  export type ExecutionResult = z.infer<typeof ExecutionResult>
}
