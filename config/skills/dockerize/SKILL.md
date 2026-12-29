---
name: dockerize
description: Designs, audits, refactors, and verifies production-grade Dockerfiles, .dockerignore files, entrypoints, Compose files, and container CI builds across any stack (.NET, Java, Go, Rust, Node, Python, PHP). Use when containerizing an app, creating, reviewing, optimizing, hardening, or debugging container images and builds.
---

# Container & Dockerfile Best Practices (`/dockerize`)

Apply these when containerizing a project or auditing/refactoring a `Dockerfile`, `.dockerignore`, Compose file, or container CI build. For an audit, report findings by severity before changing files. These are defaults: deviate only with a concise `# why:` constraint comment.

## 1. Inspect Before Writing

1. **Existing container contracts:** Read any existing `Dockerfile`, `.dockerignore`, Compose files, CI workflows, and orchestrator manifests (Swarm/K8s/ECS) first. Preserve stage names (`--target`), CI `ARG` names, entrypoint/CMD override semantics, ports, and persisted-volume UID expectations unless the user approves breaking changes.
2. **Build vs runtime config:** Separate compile-time values (`VITE_*`, `NEXT_PUBLIC_*`, which are baked into the bundle and therefore public) from runtime secrets (`DB_*`, `JWT_*`, API keys).
3. **Toolchain versions:** Read `global.json`, `go.mod`, `rust-toolchain.toml`, `.nvmrc`, `engines`, `requires-python`, `composer.json`. Match them; flag end-of-life versions instead of silently upgrading.
4. **Native/libc dependencies:** Check for `glibc` vs `musl` constraints (Rollup/Tailwind Oxide `-gnu`, Python wheels, JNI, CGo).
5. **Runtime files:** Manifests, generated assets, certs, fonts, timezone/ICU data.
6. **Write paths and ports:** What the app writes at runtime and which port it binds (or whether it is a non-HTTP worker/CLI).
7. **Liveness endpoint:** Lightweight, proves the app booted, does **not** query databases or caches. (Do not invent a fake HTTP endpoint for non-HTTP workers or CLIs.)
8. **Ask only what code can't answer:** If the repo does not reveal target runtime/arch (`linux/amd64` vs `linux/arm64`), multi-role usage (web vs worker/cron), private registry access, or breaking UID/port migration constraints on an existing service, ask 2-4 brief questions before writing instead of guessing.

## 2. Standards

### Secrets
- Never `COPY` or generate `.env`, keys, or tokens into any layer. Deleting them later does not remove them from earlier layers.
- Never pass secrets through `ARG` or `ENV`; they can be read back from image history, config, or provenance.
- Build-time secrets (private registries): `RUN --mount=type=secret` or `--mount=type=ssh`. Runtime secrets: inject from the platform.

### Least Privilege
- Run as a numeric non-root user, default `USER 10001:10001` (avoids host UID collisions). Built-in non-root users are also fine (distroless `65532`, .NET `$APP_UID`). When refactoring an existing service, flag UID/port changes that require volume `chown` or ingress/Compose updates instead of changing them silently.
- Shell-less images cannot run `useradd`; a numeric `USER` works without a passwd entry. Set `HOME` to a writable path if the app needs one.
- Code is read-only to the runtime user: `COPY --chown=root:root --chmod=u=rwX,go=rX` (`--chmod=0755` for executables). *Note:* symbolic `--chmod` requires BuildKit (`dockerfile:1.14+`); fall back to octal (`0755`/`0644` splits or builder-stage `chmod`) if building on older Buildah/Podman/Kaniko.
- Grant writes only to explicit runtime directories, e.g. `install -d -o 10001 -g 10001 -m 0750 /app/tmp`. **Never `777`.**
- Listen on a port >= 1024. Design to run with a read-only root filesystem, all capabilities dropped, and `no-new-privileges`.

### Inputs & Attack Surface
- First line: `# syntax=docker/dockerfile:1` (add `# check=error=true` below it when builds should fail on BuildKit lint findings).
- Pin base images to version + OS release (never `latest` or a bare `-slim`), plus the **multi-arch manifest list** `@sha256:` digest (top-level `Digest:` from `docker buildx imagetools inspect`, not a single-platform manifest), updated via Renovate/Dependabot. Never invent a digest.
- Prefer `COPY --from=<official image>` over downloads. Checksum every HTTP(S) download (`ADD --checksum=sha256:...`). No `curl | bash`.
- Production has no SDKs, compilers, `-dev` headers, `git`, tests, or dev dependencies. Add no package managers; if policy forbids the ones a base ships, remove them or use distroless/chiseled.
- Install OS packages and clean up in one `RUN` (`apt-get update && apt-get install -y --no-install-recommends ... && rm -rf /var/lib/apt/lists/*`, or `apk add --no-cache`).

### Stages, Size & Multi-Arch
- Order: builder stage(s) -> optional `development` -> `production` **last**, so a plain `docker build` produces it.
- **Cross-stage copies must be libc-compatible.** JARs, JS/CSS bundles, and portable .NET DLLs can move between distros. Native binaries, addons in `node_modules`, virtualenvs, and PHP extensions must be built for the runtime's libc (glibc no newer than the runtime's), unless statically linked.
- For cross-arch builds (Go, Rust, JS asset bundling), use `FROM --platform=$BUILDPLATFORM` with `$TARGETOS`/`$TARGETARCH` to avoid slow QEMU emulation, while ensuring native artifacts target `$TARGETPLATFORM`.
- Use `COPY --chown`, not a later `RUN chown -R`, which duplicates files into a new layer.

### Caching
- Copy manifests and lockfiles, install, then copy source. Put slow-changing layers first, in the final stage too.
- Use locked installs so CI fails on drift (`npm ci`, `uv sync --locked`, `cargo build --locked`, `dotnet restore --locked-mode` with a lock file).
- Cache mounts (`RUN --mount=type=cache`) are not part of layers or exported cache. Do not force offline or `--no-restore` in a step that depends on a mount filled by an earlier step.
- On ephemeral CI runners, use `--cache-from`/`--cache-to` (`type=gha` or `registry`, `mode=max`).
- `COPY a/ b/ ./` merges contents. Use one `COPY` per directory, or `COPY --parents`.
- Never compile or bundle assets at startup. Exception: cheap caching that depends on runtime env (Laravel `config:cache`).

### Runtime Reliability
- Use JSON (exec) form for `ENTRYPOINT`/`CMD`, running the real process (`node server.js`, not `npm start`).
- Keep entrypoint scripts in `docker/`: `#!/bin/sh`, `set -eu`, passthrough (`if [ "$#" -gt 0 ]; then exec "$@"; fi`), and `exec` the main process. Force LF (`.gitattributes`: `*.sh text eol=lf`) and `COPY --chmod=0755`.
- Use `--init`/`tini` only if the app spawns children it does not reap.
- In stages with piped `RUN`s: `SHELL ["/bin/bash", "-euo", "pipefail", "-c"]` (`/bin/ash` on Alpine).
- `HEALTHCHECK` in JSON form with `--start-period`, using a tool the image has (slim Python/Node lack `curl`/`wget`; use the runtime). Kubernetes ignores it, so define probes there. Shell-less images need a health binary or platform probes; non-HTTP workers use process/queue checks or platform probes.
- Log to stdout/stderr unless the app requires files.

### Compose & CI Configs
- Mirror hardening in Compose: `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, explicit `tmpfs` (e.g. `/tmp`) for runtime write paths, and `init: true` only when needed.
- Bind dev-only published ports to localhost (`127.0.0.1:<port>:<port>`) unless external access is required.
- Never use `privileged: true` or mount `/var/run/docker.sock` without explicit justification; never hardcode secrets in `environment:` (use Compose `secrets:`, gitignored `env_file:`, or platform injection).
- Pair `healthcheck:` with `depends_on: { <svc>: { condition: service_healthy } }` for startup ordering, and configure resource limits where supported.
- In CI, default push/publish targets to **Docker Hub (`<org>/<app>`)** unless the repo or user specifies another registry (e.g. GHCR/ECR); pass explicit `--platform`, `--cache-from`/`--cache-to`, and `--sbom=true --provenance=mode=max` on release builds.

## 3. Stack Quick Reference

Example stable/LTS patterns as of December 2026. **Never assume a tag exists or is still current** — keep the repo's version if supported, and always verify exact tags and multi-arch digests via `docker buildx imagetools inspect`.

| Stack | Builder | Production Runtime | Cache First | Gotchas |
|---|---|---|---|---|
| **.NET** | `mcr.microsoft.com/dotnet/sdk:10.0-noble` | `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled` (`-extra` for ICU/tzdata) or `10.0-alpine` | `*.sln`/`*.slnx`, `*.csproj`, `Directory.*.props`, `global.json`, `nuget.config` -> `dotnet restore` | .NET 8/9 are EOL. On Alpine, RID-specific publish must target `linux-musl-*`; globalization needs `icu-libs` + `DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false`. |
| **Java / Spring** | `eclipse-temurin:25-jdk-noble` | `eclipse-temurin:25-jre-alpine` or `gcr.io/distroless/java25-debian13:nonroot` | `pom.xml`/`build.gradle*` + wrapper -> resolve deps | Extract layers (`java -Djarmode=tools -jar app.jar extract --layers`); set `-XX:MaxRAMPercentage=75.0` via `JAVA_TOOL_OPTIONS`. |
| **Go** | `golang:1.27-trixie` | `gcr.io/distroless/static-debian13:nonroot` or `scratch` | `go.mod`, `go.sum` -> `go mod download` | `CGO_ENABLED=0`, `-trimpath`; `scratch` needs CA certs and tzdata copied in. |
| **Rust** | `rust:1.101-trixie` | `gcr.io/distroless/cc-debian13:nonroot` | `cargo-chef` recipe layer | Match Debian releases; use a static `musl` target for Alpine/`scratch`. |
| **Node / TS** | `node:26-trixie-slim` | `node:26-trixie-slim` or `gcr.io/distroless/nodejs26-debian13:nonroot` (or Alpine for **both** stages) | `package*.json` -> `npm ci` | Install runtime deps (`npm ci --omit=dev`) on the runtime's libc. Next.js `standalone` also needs `.next/static` and `public`. |
| **Python** | `python:3.14-slim-trixie` + `uv` | Same image; copy `.venv` to the same path | `pyproject.toml`, `uv.lock` -> `uv sync --locked --no-dev --no-install-project` | After copying source: `uv sync --locked --no-dev --no-editable`. Set `UV_PYTHON_DOWNLOADS=0`. Prefer `-slim` over Alpine for binary wheels. |
| **PHP / Laravel** | `dunglas/frankenphp:1-php8.5-trixie` + Composer binary from `composer:2` | `dunglas/frankenphp:1-php8.5-trixie` | `composer.json`, `composer.lock` -> `composer install --no-dev --no-scripts --no-autoloader` | After copying source: `composer dump-autoload --no-dev --optimize`. Non-root: `setcap -r /usr/local/bin/frankenphp`, `SERVER_NAME=:8080`, writable `/data/caddy`, `/config/caddy`, `storage`, `bootstrap/cache`. OPcache `validate_timestamps=0`; liveness `/up`. |

## 4. `.dockerignore` Baseline

Patterns are anchored at the context root, so use `**/` to match at any depth.

```gitignore
# VCS and CI
**/.git
**/.github
**/.gitlab-ci.yml
# Secrets
**/.env
**/.env.*
**/.secrets
**/secrets.*
**/*.key
**/*.pem
**/*.p12
**/*.pfx
**/*.jks
**/.npmrc
**/.pypirc
**/auth.json
**/.aws
**/.ssh
# Container files
**/Dockerfile*
**/docker-compose*
**/compose*.y*ml
# IDE, OS, AI
**/.vscode
**/.idea
**/.agents
**/graphify-out
**/.DS_Store
**/Thumbs.db
```

- **Add per stack, after confirming each is not source:** `**/node_modules`, `**/.next`, `**/dist`, `**/bin`, `**/obj`, `**/target`, `**/build`, `**/.venv`, `**/__pycache__`, `**/vendor`, `**/secrets`. (Symfony keeps real scripts in `bin/`; Go projects may commit `vendor/`; apps may have a `src/secrets/` package.)
- Exclude `**/tests` and `**/*.md` only if no build step reads them (test stages, `readme` in `pyproject.toml`, Rust `include_str!`).
- Re-include public CA certs with `!path/to/ca.pem`. Pass public values from `.env.production` as build args. If versioning reads `.git`, pass the version as a build arg.

## 5. Verification Gate (Required Before Finishing)

Run everything that applies. If a tool is unavailable, list the checks not run; **never report them as passed.**

1. **Lint:** `docker build --check --build-arg "BUILDKIT_DOCKERFILE_CHECK=error=true" .`, `hadolint Dockerfile`, `shellcheck -x docker/*.sh`. Zero findings, or an inline ignore with a `# why:` reason.
2. **Context:** Inspect what `COPY . .` receives (bounded output + secret check; substitute a local cached image if offline):
   ```sh
   docker build --no-cache --progress=plain -f- . <<'EOF'
   FROM busybox
   COPY . /ctx
   RUN echo "files: $(find /ctx -type f | wc -l)" \
    && find /ctx -maxdepth 2 \
    && (find /ctx -type f | grep -iE '(^|/)(\.git/|\.env|.*\.(key|pem|p12|pfx|jks)|id_rsa|\.npmrc|\.pypirc|auth\.json)' | head -n 50 || true)
   EOF
   ```
3. **Build:** `docker build --target production -t <app>:prod .` (and `development` if used).
4. **Image:** Confirm `docker image inspect -f '{{.Config.User}}' <app>:prod` is numeric and non-root. Review `docker history --no-trunc <app>:prod`, then run `trivy image --scanners vuln,secret --image-config-scanners secret,misconfig <app>:prod`. Confirm build tools are absent.
5. **Smoke test** with dummy env and no external DB (use an ephemeral localhost port and always clean up the container):
   ```sh
   cid=$(docker run -d --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:0:<port> <app>:prod)
   docker port "$cid" <port>
   ```
   (Add `--tmpfs`/mounts for other documented write paths.) For HTTP apps, confirm liveness and key static assets return `200`; for non-HTTP workers/CLIs, verify process health or dry-run/`--help`. Stop with `docker stop --time 10 "$cid"`, verify the exit code is not `137` (`0` or `143` without hitting the timeout), then run `docker rm -f "$cid"`.
6. **Size:** Record `docker images <app>:prod`, `docker save <app>:prod | gzip -1 | wc -c`, and `docker history --human <app>:prod`.
7. **Release (CI):** Build with `--sbom=true --provenance=mode=max`; block on fixable high/critical vulnerabilities.
