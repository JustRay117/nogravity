# Release Versioning & Delivery Convention

How a project — backend or frontend, in any language — versions, scans, tags,
and delivers its artifacts across **Docker Swarm**, **Kubernetes + Argo CD
GitOps**, and **static CDN / edge frontends**. Follow this reference when
creating or updating a CI/CD pipeline, release metadata contract, or deploy
script.

Put project-specific values (image repo, timezone `RELEASE_TZ`, branches,
servers, service names, overlay paths) in that repo's `GEMINI.md`, `AGENTS.md`,
`CLAUDE.md`, or CI secrets rather than hardcoding them into shared templates.

Placeholders used below:

| Placeholder | Meaning | Example |
| --- | --- | --- |
| `<image-repo>` | Container image repository (Docker Hub, GHCR, ECR, etc.) | `myorg/backend-api` *(or `ghcr.io/myorg/backend-api`)* |
| `<env>` | Target environment | `dev`, `staging`, `production` |
| `<service>` | Swarm service or Kubernetes workload name | `backend_api_core` |
| `<deployer-dir>` | Folder on a Swarm server holding deploy scripts | `/home/deploy/deployer` |
| `<gitops-repo>` | Repository holding Kubernetes Kustomize overlays | `myorg/k8s-gitops` |

---

## 1. The version string & immutability

### Primary standard (all new, modernized, and Kubernetes-bound services)

Build **once** from a commit, produce one **environment-agnostic** immutable
artifact, and promote that exact digest across environments (`dev` -> `staging`
-> `production`):

```text
RELEASE_TAG = v<YYYY.MM.DD>.<run_number>-<short_sha>
IMAGE_REF   = <image-repo>:<RELEASE_TAG>@sha256:<digest>

example tag = v2026.12.29.45-a1b2c3d
example ref = myorg/backend-api:v2026.12.29.45-a1b2c3d@sha256:9f86d081...
```

| Part | Source | Why |
| --- | --- | --- |
| `YYYY.MM.DD` | Commit date (`TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD`) | Human-readable and deterministic — re-running a failed workflow after midnight produces the exact same date. Defaults to `UTC`; set `RELEASE_TZ` (e.g. `Asia/Jakarta`) in workflow `env:` if your team standardizes on a local timezone. |
| `<run_number>` | `${{ github.run_number }}` | Monotonic per workflow, zero external state to store. |
| `<short_sha>` | `git rev-parse --short=7 HEAD` | Ties any running container directly to its exact Git commit without looking up tags. |
| `@sha256:<digest>` | Output digest from `docker/build-push-action` | Guarantees staging and production run byte-for-byte identical layers. |

- Never bake `BUILD_ENV` or environment-specific URLs/secrets into backend
  images. Supply runtime config via Swarm env/secrets, Kubernetes
  ConfigMaps/Secrets, or a secrets manager.
- Never force-overwrite (`git tag -f` / `git push -f`) a deployed production
  tag.
- Do **not** run CI semver bumps (`npm version patch`, `mvn versions:set`, etc.)
  that commit back to the branch during release builds.

### Legacy Swarm exception (deprecated for new / Kubernetes services)

Only for **existing legacy Swarm repos** that still maintain diverging per-env
branches or build-time environment configs:

```text
RELEASE_TAG = <deploy-branch>-v<YYYY.MM.DD>.<run_number>-<short_sha>
example     = myapp-staging-v2026.12.29.45-a1b2c3d
```

Set `TAG_PREFIX='<deploy-branch>-v'` in the Swarm deploy script. Never use this
mode for new services or anything migrating to Kubernetes.

---

## 2. One identifier everywhere & container registry

`RELEASE_TAG` (paired with its `@sha256:<digest>`) is the **only** release
identifier. Never invent a second version string.

| Place | Value |
| --- | --- |
| Container image | `<image-repo>:<RELEASE_TAG>` (deployed by `<image-repo>:<RELEASE_TAG>@sha256:<digest>`) |
| Git tag on GitHub | `<RELEASE_TAG>` (annotated, pushed **after** first verified deploy) and/or `deployed/<env>/<RELEASE_TAG>` |
| Image metadata | `ENV APP_VERSION` + OCI labels (`version`, `revision`, `source`) |
| Running app | Logged once at startup (JSON to `stdout`); included in `GET /health` |
| GitHub UI | Job `environment:` (Deployments page) + Step Summary |
| Kubernetes GitOps | `images:` entry (`newTag` + `digest`) in `k8s/apps/overlays/<env>/kustomization.yaml` |

### Container registry & least-privilege auth

- **Registry-agnostic:** Keep `IMAGE_REPO` parameterized in workflow `env:`
  (e.g. Docker Hub `<org>/<app>`, GHCR `ghcr.io/<org>/<app>`, AWS ECR, GAR, or
  ACR Enterprise) so switching registries is a two-line change (`IMAGE_REPO` +
  login step).
- **Least privilege:**
  - CI secrets (`REGISTRY_USER`, `REGISTRY_PASS`, or OIDC federation) use a
    scoped **Read/Write** credential (never an account password).
  - Swarm servers (`docker login`) and Kubernetes `imagePullSecret`s use a
    separate **Read-only** pull token (e.g. Docker Hub Read-only Access Token
    or GitHub fine-grained `read:packages`).
- Use an SLA-backed registry tier in production (avoid free/personal tiers
  without pull limits or availability SLAs).

---

## 3. CI pipeline (GitHub Actions)

Pipeline order (build and scan **once**, then promote the exact digest):

1. `concurrency:` per environment (`cancel-in-progress: false`) so two pushes
   cannot deploy out of order.
2. Checkout (`fetch-depth: 0` for secret scanning), **Gitleaks** secret scan,
   and **SAST / unit tests**.
3. Generate `RELEASE_TAG` (single canonical output).
4. Build image locally (`load: true`, `push: false`) and run **Trivy** CVE scan
   (`CRITICAL,HIGH`, `exit-code: 1` — vulnerable images are never pushed or
   deployed).
5. Push `<image-repo>:<RELEASE_TAG>` with **SBOM + provenance (`mode=max`)**
   attestations and export `IMAGE_REF=<image-repo>:<RELEASE_TAG>@<digest>`.
6. Promote `IMAGE_REF` through environments via the target delivery adapter
   (**Section 6A** Swarm, **6B** Kubernetes/Argo CD, or **6C** Static CDN/Edge),
   gated by GitHub Environment approvals for `production`.
7. Create and push the annotated Git tag **only after deploy verification
   succeeds**, then write the Step Summary.

> **Action pinning & injection safety:** In production repos, pin third-party
> Actions (especially `gitleaks-action`, `trivy-action`, and
> `appleboy/ssh-action`) to full 40-char commit SHAs with a `# vX.Y.Z` comment.
> Always pass dynamic values through `env:` / `envs:` rather than interpolating
> `${{ ... }}` inside shell `run:` / `script:` blocks.

Template (build-once + promote to Swarm; swap the deploy step for Section 6B
when moving a repo to Kubernetes/Argo CD):

```yaml
name: Build & Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:

env:
  IMAGE_REPO: <image-repo>         # e.g. myorg/backend-api or ghcr.io/myorg/backend-api
  RELEASE_TZ: UTC                  # override per team/repo, e.g. Asia/Jakarta

jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    outputs:
      release_tag: ${{ steps.version.outputs.release_tag }}
      image_ref: ${{ steps.ref.outputs.image_ref }}

    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Secret scan (Gitleaks)
        uses: gitleaks/gitleaks-action@v2
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

      # Add stack-specific SAST (CodeQL / linter) and unit tests here.

      - name: Generate version
        id: version
        run: |
          COMMIT_DATE="$(TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD)"
          SHORT_SHA="$(git rev-parse --short=7 HEAD)"
          RELEASE_TAG="v${COMMIT_DATE}.${GITHUB_RUN_NUMBER}-${SHORT_SHA}"
          echo "release_tag=${RELEASE_TAG}" >> "$GITHUB_OUTPUT"
          echo "Release tag: ${RELEASE_TAG}"

      - uses: docker/setup-buildx-action@v3

      - name: Build image for vulnerability scan
        uses: docker/build-push-action@v6
        with:
          context: .
          load: true
          push: false
          tags: local/scan:${{ steps.version.outputs.release_tag }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
          build-args: |
            APP_VERSION=${{ steps.version.outputs.release_tag }}
            GIT_SHA=${{ github.sha }}
            GIT_REPO=${{ github.server_url }}/${{ github.repository }}

      - name: Vulnerability scan (Trivy)
        uses: aquasecurity/trivy-action@0.28.0
        with:
          image-ref: local/scan:${{ steps.version.outputs.release_tag }}
          format: table
          exit-code: '1'
          ignore-unfixed: true
          severity: CRITICAL,HIGH

      - uses: docker/login-action@v3
        with:
          # For GHCR: add `registry: ghcr.io`, `username: ${{ github.actor }}`,
          # `password: ${{ secrets.GITHUB_TOKEN }}` (with `packages: write`).
          username: ${{ secrets.REGISTRY_USER }}
          password: ${{ secrets.REGISTRY_PASS }}

      - name: Push image with SBOM & provenance
        id: push
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          sbom: true
          provenance: mode=max
          tags: ${{ env.IMAGE_REPO }}:${{ steps.version.outputs.release_tag }}
          cache-from: type=gha
          build-args: |
            APP_VERSION=${{ steps.version.outputs.release_tag }}
            GIT_SHA=${{ github.sha }}
            GIT_REPO=${{ github.server_url }}/${{ github.repository }}

      - name: Export immutable image reference
        id: ref
        env:
          RELEASE_TAG: ${{ steps.version.outputs.release_tag }}
          DIGEST: ${{ steps.push.outputs.digest }}
        run: |
          IMAGE_REF="${IMAGE_REPO}:${RELEASE_TAG}@${DIGEST}"
          echo "image_ref=${IMAGE_REF}" >> "$GITHUB_OUTPUT"
          echo "Image ref: ${IMAGE_REF}"

  deploy-staging:
    needs: build
    runs-on: ubuntu-latest
    environment: staging
    concurrency:
      group: deploy-staging
      cancel-in-progress: false
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4

      # Adapter 6A (Docker Swarm) — replace with Adapter 6B for Kubernetes/Argo CD
      - name: Deploy to Swarm (staging)
        uses: appleboy/ssh-action@v1
        env:
          IMAGE_REF: ${{ needs.build.outputs.image_ref }}
        with:
          host: ${{ secrets.STAGING_HOST }}
          port: ${{ secrets.STAGING_SSH_PORT }}     # omit or set 22 if default
          username: ${{ secrets.STAGING_SSH_USER }}
          key: ${{ secrets.STAGING_SSH_KEY }}
          fingerprint: ${{ secrets.STAGING_SSH_FINGERPRINT }}
          script_stop: true
          envs: IMAGE_REF
          script: |
            <deployer-dir>/deploy-<service>.sh "$IMAGE_REF"

      - name: Tag deployed commit
        env:
          RELEASE_TAG: ${{ needs.build.outputs.release_tag }}
          IMAGE_REF: ${{ needs.build.outputs.image_ref }}
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898283+github-actions[bot]@users.noreply.github.com"
          if ! git rev-parse -q --verify "refs/tags/${RELEASE_TAG}" >/dev/null; then
            git tag -a "$RELEASE_TAG" -m "Released ${IMAGE_REF}"
            git push origin "refs/tags/${RELEASE_TAG}"
          fi

      - name: Summary
        env:
          RELEASE_TAG: ${{ needs.build.outputs.release_tag }}
          IMAGE_REF: ${{ needs.build.outputs.image_ref }}
        run: |
          {
            echo "### Deployed \`${RELEASE_TAG}\` to \`staging\`"
            echo "| | |"
            echo "|---|---|"
            echo "| Image | \`${IMAGE_REF}\` |"
            echo "| Commit | \`${GITHUB_SHA}\` |"
          } >> "$GITHUB_STEP_SUMMARY"

  deploy-production:
    needs: [build, deploy-staging]
    runs-on: ubuntu-latest
    environment: production         # configure required reviewers in GitHub Settings
    concurrency:
      group: deploy-production
      cancel-in-progress: false
    permissions:
      contents: write
    steps:
      # Same deploy adapter as staging, targeting production host/secrets
      # (or GitOps PR to overlays/production/ in Section 6B), using the exact
      # `${{ needs.build.outputs.image_ref }}` verified in staging.
      - env:
          IMAGE_REF: ${{ needs.build.outputs.image_ref }}
        run: echo "Promote ${IMAGE_REF} to production"
```

---

## 4. Dockerfile release-metadata contract

Use `/dockerize` to author and harden the Dockerfile itself (pinned base
images, multi-stage layout, non-root `USER`, read-only root FS, exec-form
`ENTRYPOINT`, no `curl`/`wget`/`sh` in distroless/chiseled images, and local
verification).

Add this release-metadata block to the **final** stage (`ARG`s do not carry
across multi-stage builds):

```dockerfile
ARG APP_VERSION=unknown
ARG GIT_SHA=unknown
ARG GIT_REPO=unknown

LABEL org.opencontainers.image.version=$APP_VERSION \
      org.opencontainers.image.revision=$GIT_SHA \
      org.opencontainers.image.source=$GIT_REPO

ENV APP_VERSION=$APP_VERSION
```

Ensure graceful shutdown handling (`SIGTERM` received directly by PID 1 via
exec-form `ENTRYPOINT`, with drain timeout >= 30s).

---

## 5. App version exposure & health endpoints

### Backends: runtime `APP_VERSION` + dual probes

Read `APP_VERSION` at runtime, log it once at startup (structured JSON to
`stdout`), and expose **two** lightweight endpoints:

| Endpoint | Purpose | Behavior |
| --- | --- | --- |
| `GET /health` | **Liveness** (Swarm / K8s `livenessProbe`) | Fast, zero DB/external calls; returns `200 OK` `{ "status": "Healthy", "version": "<APP_VERSION>" }`. |
| `GET /ready` | **Readiness** (K8s `readinessProbe` / load balancer) | Checks critical dependencies (e.g., primary DB connectivity). Never wire DB checks into liveness, or a brief DB blip kills every pod. |

| Stack | Read `APP_VERSION` with |
| --- | --- |
| .NET / ASP.NET Core | `configuration["APP_VERSION"] ?? "unknown"` *(or `Environment.GetEnvironmentVariable("APP_VERSION")`)* |
| Node.js | `process.env.APP_VERSION ?? 'unknown'` |
| Java / Spring Boot | `@Value("${APP_VERSION:unknown}") String version;` |
| Go | `os.Getenv("APP_VERSION")` |
| Python | `os.environ.get("APP_VERSION", "unknown")` |
| PHP / Laravel | `config('app.version')` mapped to `env('APP_VERSION', 'unknown')` |

### Static frontends (SPA)

- Use **relative same-origin API paths** (`/api/*`) so a single static `dist/`
  build works across environments without baking environment URLs into JS.
- Before building, write `APP_VERSION` into app metadata and emit a static
  `/version.json` file (`{ "version": "<RELEASE_TAG>", "revision": "<GIT_SHA>" }`)
  so deployments and CDN cache purges can be verified with one HTTP request.
- For local dev builds, fall back to `package.json` version.

---

## 6. Delivery adapters

### 6A. Docker Swarm

Keep one script per service at `<deployer-dir>/deploy-<service>.sh` (tracked
template at `deployer/deploy-<service>.sh`; each server keeps a copy with its
`CONFIG` block set).

The script must:
1. Require `<tag>` or `<image-repo>:<tag>@sha256:<digest>` as `$1` — never
   default to `latest` and reject invalid tags, malformed digests, or
   cross-repo references.
2. Fail fast if `$SERVICE_NAME` does not exist on the host.
3. Pull the exact image, resolve/pin its `@sha256:` digest, and run
   `docker service update` with `--restart-max-attempts 0` (so transient infra
   hiccups self-heal instead of leaving a service stuck at `0/1`) and
   `--update-failure-action=rollback`.
4. Leave ports, mounts, networks, and secrets in the Swarm stack file (do not
   hardcode `--publish-add` in the image deploy script).
5. Verify **both** `UpdateStatus.State` (`completed`) and that the service spec
   now runs the exact `@sha256:<digest>`, exiting non-zero on rollback or pause
   so CI fails and **no Git tag is pushed**.

Template:

```bash
#!/usr/bin/env bash
# Usage: deploy-<service>.sh <image-tag[@sha256:digest]>
set -euo pipefail

# ---------------------------------------------------------------- CONFIG ----
IMAGE_REPO='<image-repo>'        # e.g. myorg/backend-api
SERVICE_NAME='<service>'         # Swarm service name
TAG_PREFIX='v'                   # 'v' for standard; '<deploy-branch>-v' for legacy Swarm only
UPDATE_ORDER='start-first'       # use 'stop-first' if the service binds a host-mode port
HEALTH_CMD=''                    # optional; leave empty for distroless/chiseled images
# ----------------------------------------------------------------------------

current_image() {
  docker service inspect "$SERVICE_NAME" \
    --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'
}

TAG_OR_REF="${1:-}"
if [[ -z "$TAG_OR_REF" ]]; then
  echo "Usage: $0 <image-tag[@sha256:digest]>   (e.g. ${TAG_PREFIX}2026.12.29.45-a1b2c3d)" >&2
  if docker service inspect "$SERVICE_NAME" >/dev/null 2>&1; then
    echo "Currently deployed: $(current_image)" >&2
  fi
  exit 1
fi

if ! docker service inspect "$SERVICE_NAME" >/dev/null 2>&1; then
  echo "ERROR: Swarm service '$SERVICE_NAME' does not exist on this host." >&2
  exit 1
fi

ARG_NORM="${TAG_OR_REF#"$IMAGE_REPO:"}"
TAG_PART="${ARG_NORM%%@*}"
DIGEST_PART=""
if [[ "$ARG_NORM" == *"@"* ]]; then
  DIGEST_PART="${ARG_NORM#*@}"
  if [[ ! "$DIGEST_PART" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    echo "Refusing to deploy '$TAG_OR_REF': invalid digest '$DIGEST_PART'." >&2
    exit 1
  fi
fi

if [[ ! "$TAG_PART" =~ ^[A-Za-z0-9_.-]+$ ]] \
  || [[ "$TAG_PART" == "latest" || "$TAG_PART" == *"-latest" || "$TAG_PART" != "$TAG_PREFIX"* ]]; then
  echo "Refusing to deploy '$TAG_OR_REF': tag '$TAG_PART' must start with '$TAG_PREFIX' and never be 'latest'." >&2
  exit 1
fi

PULL_REF="${IMAGE_REPO}:${TAG_PART}"
if [[ -n "$DIGEST_PART" ]]; then
  PULL_REF="${PULL_REF}@${DIGEST_PART}"
fi

echo "Service : $SERVICE_NAME"
echo "Current : $(current_image)"
echo "Target  : $PULL_REF"

docker pull "$PULL_REF"

if [[ -n "$DIGEST_PART" ]]; then
  TARGET_DIGEST="$DIGEST_PART"
else
  TARGET_DIGEST="$(docker image inspect "$PULL_REF" --format '{{range .RepoDigests}}{{println .}}{{end}}' \
    | awk -F'@' 'NF==2 && $2 ~ /^sha256:[0-9a-f]{64}$/ {print $2; exit}')"
  if [[ -z "$TARGET_DIGEST" ]]; then
    echo "ERROR: could not resolve @sha256 digest for '$PULL_REF'." >&2
    exit 1
  fi
fi
TARGET_REF="${IMAGE_REPO}:${TAG_PART}@${TARGET_DIGEST}"

UPDATE_ARGS=(
  --with-registry-auth=true
  --image="$TARGET_REF"
  --update-order="$UPDATE_ORDER"
  --update-failure-action=rollback
  --update-delay 5s
  --rollback-order=stop-first
  --restart-condition=any
  --restart-delay 5s
  --restart-max-attempts 0
  --restart-window 120s
)
if [[ -n "$HEALTH_CMD" ]]; then
  UPDATE_ARGS+=(
    --health-cmd="$HEALTH_CMD"
    --health-interval 10s
    --health-retries 3
    --health-start-period 60s
    --health-timeout 5s
  )
fi

docker service update "${UPDATE_ARGS[@]}" "$SERVICE_NAME"

UPDATE_STATE="$(docker service inspect "$SERVICE_NAME" --format '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}')"
DEPLOYED="$(current_image)"
if [[ "$UPDATE_STATE" != "completed" && -n "$UPDATE_STATE" ]] || [[ "$DEPLOYED" != *"@${TARGET_DIGEST}" ]]; then
  echo "Deploy FAILED: state='${UPDATE_STATE:-none}', image='$DEPLOYED', expected '*@${TARGET_DIGEST}'." >&2
  exit 1
fi

echo "Deployed $DEPLOYED"
```

Swarm operational note:
- **Disk hygiene:** Unique tags accumulate on Swarm hosts. Schedule periodic
  `docker image prune -a --filter "until=168h" -f` (never `--volumes`, and keep
  recent images for fast rollback).

### 6B. Kubernetes + Argo CD GitOps

Private Kubernetes nodes should require **zero inbound port 22** (no SSH from
GitHub Actions). Instead of SSH push:

1. CI updates `k8s/apps/overlays/<env>/kustomization.yaml` in `<gitops-repo>`:
   ```yaml
   images:
     - name: <image-repo>
       newTag: v2026.12.29.45-a1b2c3d
       digest: sha256:9f86d081...
   ```
2. For `dev`, CI may commit directly; for `staging` and `production`, CI opens a
   **Pull Request** (branch protection + reviewer approval as the change gate).
3. **Argo CD** reconciles the approved manifest, rolls out pods using
   `readinessProbe` (`GET /ready`) + `livenessProbe` (`GET /health`) +
   `PodDisruptionBudget`, and pulls private images via a read-only
   `imagePullSecret` (synced from your secrets manager / SOPS).

### 6C. Static frontend on CDN / Edge (ESA, Cloudflare Pages, S3+CloudFront, etc.)

1. Build pure static `dist/` once (with relative `/api/*` paths and
   `/version.json`).
2. Upload/deploy `dist/` to your CDN/edge platform (e.g. Alibaba Cloud ESA /
   OSS origin, Cloudflare Pages, or S3+CloudFront) and purge cached entrypoints
   (`index.html`, `/version.json`).
3. Verify `curl -fsS https://<site>/version.json` reports the expected
   `RELEASE_TAG` before tagging the commit.

---

## 7. Operating, rollback & schema compatibility

```bash
# --- Docker Swarm ---
# What's running?
docker service inspect <service> --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'

# Inspect commit / OCI labels
docker image inspect <image-repo>:<tag> --format '{{json .Config.Labels}}'

# Roll back = deploy an older tag/digest
<deployer-dir>/deploy-<service>.sh v<older-version>

# --- Kubernetes / Argo CD ---
# What's running?
kubectl -n <namespace> get deploy <service> -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'

# Roll back = revert the GitOps commit/PR in <gitops-repo> (Argo CD syncs automatically)

# --- Git ---
git fetch --tags && git tag -l 'v*' --sort=-creatordate | head
```

**Database schema rule (expand-and-contract):** Every DB migration must remain
backward-compatible with at least the previous (`N-1`) application release
(add new columns/tables before switching code; drop old columns only in a later
release) so image rollback never breaks against a migrated schema.

---

## 8. Don'ts

- Don't push, deploy, or reference `latest` / `*-latest` tags.
- Don't bake `BUILD_ENV` or environment-specific secrets/URLs into backend
  images.
- Don't invent another version format, prefix, or separator per project.
- Don't run self-hosted GitHub Actions runners on production servers.
- Don't use non-SLA/free-tier personal registries in production.
- Don't set `--restart-max-attempts > 0` in Swarm deploy scripts (causes stuck
  `0/1` services).
- Don't force-overwrite (`git tag -f`) deployed production Git tags or tag
  before deploy verification passes.
- Don't interpolate `${{ ... }}` directly inside shell `run:` / `script:` blocks
  (pass via `env:` / `envs:`).
- Don't let a deploy script run without an explicit tag/digest.
- Don't put secrets, internal hostnames, or real IPs in this file; keep them in
  each repo's `GEMINI.md` / `AGENTS.md` / `CLAUDE.md` or CI secrets.
