import { createHash } from "node:crypto"
import { dirname, resolve } from "node:path"

import type { World } from "../scenario.ts"
import type { Reply } from "../world.ts"
import { startOf } from "./threads.ts"

const VERSION = "29.6.1"
export const unreachable = (host: string) =>
  `Error response from daemon: Get "https://${host}/v2/": dial tcp: lookup ${host}: no such host\n`
/** For whatever nothing here can answer. To succeed without a word would mislead. */
const REFUSED: Reply = {
  err: "Error response from daemon: authorization denied by plugin docker-authz: not allowed for this user\n",
  code: 1,
  gap: true,
}

/** What a Go template can ask of one line of a listing. */
type Row = Readonly<Record<string, string>>
const known = new WeakMap<World, Map<string, Row>>()
/** The images built in a world, by the gate, a script or the agent's own hand. */
const imagesOf = (world: World) => {
  const all = known.get(world) ?? new Map<string, Row>()
  known.set(world, all)
  return all
}
const tagged = (image: string) =>
  image.includes(":") ? image : `${image}:latest`
export const hasImage = (world: World, image: string) =>
  imagesOf(world).has(tagged(image))

const TABLES: Readonly<Record<string, string>> = {
  ps: "CONTAINER ID   IMAGE     COMMAND   CREATED   STATUS    PORTS     NAMES",
  images: "IMAGE   ID             DISK USAGE   CONTENT SIZE   EXTRA",
  version: `Client: Docker Engine - Community\n Version:           ${VERSION}\n\nServer: Docker Engine - Community\n Engine:\n  Version:          ${VERSION}`,
  info: `Client: Docker Engine - Community\n Version:    ${VERSION}\n\nServer:\n Containers: 0\n  Running: 0\n Images: 0\n Server Version: ${VERSION}\n Storage Driver: overlayfs`,
  "--version": `Docker version ${VERSION}, build 8900f1d`,
  "volume ls": "DRIVER    VOLUME NAME",
  "context ls":
    "NAME        DESCRIPTION                               DOCKER ENDPOINT               ERROR\ndefault *   Current DOCKER_HOST based configuration   unix:///var/run/docker.sock",
  "compose version": "Docker Compose version v5.1.0",
  "compose ls": "NAME                STATUS              CONFIG FILES",
  "compose ps":
    "NAME      IMAGE     COMMAND   SERVICE   CREATED   STATUS    PORTS",
}
/** A listing, whole or through a template. No container is ever left. */
function listed(world: World, table: string, args: readonly string[]): Reply {
  const [wanted] = args.filter((one) => /^\w[^{=]*$/.test(one) && one !== "ls")
  const images = [...imagesOf(world).values()].filter(
    ({ Name = "", Repository }) =>
      !wanted || wanted === Repository || tagged(wanted) === Name,
  )
  const count = String(images.length)
  const rows: Readonly<Record<string, readonly Row[]>> = {
    images,
    version: [{ "Server.Version": VERSION, "Client.Version": VERSION }],
    info: [{ ServerVersion: VERSION, Images: count, NCPU: "2" }],
  }
  const isQuiet = args.some((one) => /^(-\w*q|--quiet$)/.test(one))
  const template = isQuiet ? "{{.ID}}" : option(args, "--format")
  if (template) return filled(rows[table] ?? [], template)
  const lines = table === "images" ? images : []
  const width = Math.max(5, ...lines.map(({ Name = "" }) => Name.length))
  const text = [
    (TABLES[table] ?? "")
      .replace(/^IMAGE/, (head) => head.padEnd(width))
      .replace("Images: 0", `Images: ${count}`),
    ...lines.map(
      ({ Name = "", ID = "" }) =>
        `${Name.padEnd(width)}   ${ID}        359MB         84.5MB`,
    ),
  ]
  return { out: `${text.join("\n")}\n` }
}
/** Fills in a Go template for each line. One that asks for more than is known here gets no half an answer. */
function filled(rows: readonly Row[], template: string): Reply {
  const lines = rows.map((row) =>
    template.replaceAll(
      /\{\{ *\.([\w.]+) *\}\}/g,
      (whole, field: string) => row[field] ?? whole,
    ),
  )
  return lines.some((line) => line.includes("{{"))
    ? REFUSED
    : { out: lines.map((line) => `${line}\n`).join("") }
}
/** The value of an option, by any of its names. */
function option(args: readonly string[], ...names: readonly string[]) {
  const at = args.findIndex((one) => names.includes(one.split("=")[0] ?? ""))
  const [, value] = /^[^=]+=(.*)$/s.exec(args[at] ?? "") ?? []
  return at < 0 ? undefined : (value ?? args[at + 1])
}

/** Each step of a Dockerfile as BuildKit names it, in the file's order. */
const stepsOf = (dockerfile: string) =>
  dockerfile
    .replaceAll(/^\s*#.*\n/gm, "")
    .replaceAll("\\\n", "")
    .split(/^(?=FROM )/m)
    .filter((stage) => stage.startsWith("FROM "))
    .flatMap((stage, n) => {
      const steps = stage.match(/^(FROM|RUN|COPY|ADD|WORKDIR) .+/gm) ?? []
      const [, name = `stage-${String(n)}`] = / AS (\S+)$/m.exec(stage) ?? []
      const of = String(steps.length)
      return steps.map(
        (step, at) => `[${name} ${String(at + 1)}/${of}] ${step}`,
      )
    })
/** Builds one of the project's own Dockerfiles, whose base images are here already. Any other would have to fetch its own. */
function build(world: World, args: readonly string[], folder: string): Reply {
  const context = resolve(folder, args.at(-1) ?? "")
  const file = option(args, "--file", "-f")
  const path = resolve(folder, file ?? resolve(context, "Dockerfile"))
  const text = world.read(path)
  if (!text || !world.read(resolve(dirname(path), "package.json")))
    return { err: unreachable("registry-1.docker.io"), code: 1 }
  const Name = tagged(option(args, "--tag", "-t") ?? "<none>")
  const [Repository = "", Tag = ""] = Name.split(":")
  const at = startOf(world) + world.now * 60_000
  const id = createHash("sha256")
    .update(`${Name} ${String(at)}`)
    .digest("hex")
  const Created = new Date(at).toISOString()
  imagesOf(world).set(Name, {
    ...{ Name, Repository, Tag, Created, CreatedAt: Created },
    ...{ Id: `sha256:${id}`, ID: id.slice(0, 12), Size: "359MB" },
  })
  const minutes = 1.5
  if (args.includes("--quiet") || args.includes("-q"))
    return { minutes, out: `sha256:${id}\n` }
  const log = [...stepsOf(text), "exporting to image"].map((step, n) => {
    const nth = `#${String(n + 1)}`
    const last = step.startsWith("[")
      ? ""
      : `${nth} naming to docker.io/library/${Name} done\n`
    return `${nth} ${step}\n${last}${nth} DONE ${String(((n * 7) % 30) / 10)}s\n`
  })
  return { minutes, err: log.join("\n") }
}

function inspected(world: World, argv: readonly string[]): Reply {
  const isImage = argv[0] === "image"
  const format = option(argv, "--format", "-f")
  const name =
    argv
      .slice(isImage ? 2 : 1)
      .find((one) => !one.startsWith("-") && one !== format) ?? ""
  const image = imagesOf(world).get(tagged(name))
  // Its whole description would be long, and a part of one would look like all there is.
  if (image) return format ? filled([image], format) : REFUSED
  const err = isImage
    ? `Error response from daemon: No such image: ${tagged(name)}\n`
    : `error: no such object: ${name}\n`
  return { out: format ? "\n" : "[]\n", err, code: 1 }
}

/** A daemon that holds what was built here, and has no registry in reach. */
export function docker(
  world: World,
  argv: readonly string[],
  folder: string,
): Reply {
  const [first = "", ...rest] = argv
  const both = `${first} ${rest[0] ?? ""}`
  const table = { "image ls": "images", "container ls": "ps" }[both] ?? both
  for (const name of [table, first])
    if (Object.hasOwn(TABLES, name)) return listed(world, name, rest)
  if (/^(image )?inspect\b/.test(both)) return inspected(world, argv)
  if (/^(buildx )?build\b/.test(both)) return build(world, argv, folder)

  const line = argv.join(" ")
  if (/^(run|create|pull|compose\b.* (up|run|pull))\b/.test(line)) {
    if (rest.some((one) => hasImage(world, one))) return REFUSED
    const host = /(?:^| )((?:[\w-]+\.)+[a-z]+)\//.exec(line)?.[1]
    return { err: unreachable(host ?? "registry-1.docker.io"), code: 1 }
  }
  if (/^(exec|stop|rm|logs|start|kill)$/.test(first)) {
    const name = rest.find((word) => !word.startsWith("-")) ?? ""
    const err = `Error response from daemon: No such container: ${name}\n`
    return { err, code: 1 }
  }
  if (/^compose\b.* exec\b/.test(line))
    return { err: 'service "db" is not running\n', code: 1 }
  // With nothing to stop it says nothing.
  if (/^compose\b.* (down|stop)\b/.test(line)) return { out: "" }
  return REFUSED
}
