---
name: release-versioning
description: Standardizes container release versioning, immutable digest promotion, registry least-privilege auth, runtime OCI/APP_VERSION and /health+/ready+/version.json contracts, rollback & expand-and-contract DB rules, and deployment adapters across Docker Swarm, Kubernetes + Argo CD GitOps, and static CDN/edge frontends. Use when defining image version tags, /health or /ready endpoints, /version.json, Swarm/K8s/CDN deploy scripts, or release rollback contracts.
---

# Release Versioning & Delivery Standard (`/release-versioning`)

Apply this skill whenever establishing or updating release version tags,
immutable digest promotion, runtime version/probe exposure, registry auth
boundaries, deploy scripts, or rollback contracts across any backend or
frontend repository.

- For full copy-ready templates (OCI metadata block, Swarm `deploy-<service>.sh`,
  Kustomize overlay contract, static CDN/edge `/version.json` check, and
  rollback commands), read [references/VERSIONING.md](./references/VERSIONING.md).
- Pair cleanly with the sibling skills rather than duplicating their rules:
  - **`/dockerize`** owns Dockerfile authoring/hardening, `.dockerignore`,
    entrypoints, Compose, and local container smoke tests.
  - **`/github-workflow`** owns 3-stage parallel GitHub Actions CI/CD workflows
    (`.github/workflows/*.yml`), security scanners, `.github/dependabot.yml`,
    `.trivyignore`, and `scripts/ci-local.sh`.

## Hard Rules

- **One immutable identifier:** `RELEASE_TAG = v<YYYY.MM.DD>.<run_number>-<short_sha>`
  using the commit date (`TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD`,
  overridable via `RELEASE_TZ` in repo config/workflow for a team's local
  timezone), deployed by exact digest `<image-repo>:<RELEASE_TAG>@sha256:<digest>`.
- **Build once, promote anywhere:** Never bake `BUILD_ENV` or environment-specific
  URLs/secrets into backend images. *(Legacy Swarm Exception only for existing
  diverging-branch repos: `<deploy-branch>-v<YYYY.MM.DD>.<run_number>-<short_sha>`;
  never for new or Kubernetes-bound services.)*
- **Docker Hub default & least privilege:** Default to **Docker Hub
  (`<org>/<app>`)** unless the repo or user explicitly specifies another
  registry (e.g. GHCR/ECR). Parameterize `IMAGE_REPO` in workflow `env:` or
  `vars.IMAGE_REPO` (never derived from `secrets.*`, so GitHub Actions never
  masks downstream outputs). Use a scoped Read/Write Access Token (or OIDC) in
  CI and a separate **Read-only** pull token / `imagePullSecret` on Swarm hosts
  and Kubernetes clusters. Use an SLA-backed registry tier for production.
- **No `latest`, no force-overwrites, no self-hosted prod runners:** Never push
  or deploy `latest`/`*-latest`, never `git tag -f` deployed prod tags, never
  tag before deploy verification passes, and never run self-hosted GitHub
  Actions runners on production hosts.
- **No secrets or real hosts in shared templates:** Keep repo-specific values
  (image repo, `RELEASE_TZ`, hosts, service names, overlays) in that repo's
  `GEMINI.md` / `AGENTS.md` / `CLAUDE.md` or CI secrets.

## Procedure

1. **Inspect the target repo first:** Identify stack (`.NET`, Node/TS, Java,
   Go, Python, PHP/Laravel, or static SPA), branching model (trunk vs. legacy
   per-env branches), timezone preference (`UTC` default or team `RELEASE_TZ`),
   and target delivery adapter (**6A Swarm**, **6B K8s + Argo CD**, or
   **6C Static CDN/Edge**).
2. **Add the release-metadata contract to the final Dockerfile stage** (use
   `/dockerize` for base image pinning, non-root `USER`, read-only FS,
   exec-form `ENTRYPOINT`, and distroless/chiseled hardening):
   - Add `ARG APP_VERSION=unknown`, `ARG GIT_SHA=unknown`, `ARG GIT_REPO=unknown`,
     OCI labels (`org.opencontainers.image.version`, `revision`, `source`), and
     `ENV APP_VERSION=$APP_VERSION`.
   - Confirm graceful shutdown (`SIGTERM` drain >= 30s) and no unnecessary
     `curl`/`wget`/`sh` installed in distroless/chiseled images.
3. **Wire runtime version exposure & dual probes:**
   - **Backends:** Log `APP_VERSION` once at startup (structured JSON to
     `stdout`); expose `GET /health` (fast liveness, zero DB/external calls,
     returns `{"status":"Healthy","version":"<APP_VERSION>"}`) and `GET /ready`
     (readiness checking critical DB/external dependencies).
   - **Static frontends:** Keep relative same-origin `/api/*` paths; inject
     `APP_VERSION` before build and emit `/version.json`.
4. **Align CI/CD pipeline contract** (use **`/github-workflow`** to scaffold
   `.github/workflows/workflow.yml`, `.github/dependabot.yml`, `.trivyignore`,
   and `scripts/ci-local.sh`):
   - Enforce parallel Stage 1 security gates -> single environment-agnostic
     build + Trivy image CVE gate -> push with `sbom: true` &
     `provenance: mode=max` -> immutable `IMAGE_REF` promotion -> post-verify
     annotated Git tag.
5. **Configure the target delivery adapter** (from [references/VERSIONING.md](./references/VERSIONING.md)):
   - **Swarm (6A):** Create `deployer/deploy-<service>.sh` from template with
     `--restart-max-attempts 0`, `--update-failure-action=rollback`, no
     unconditional `--publish-add`, pre-flight service check, strict
     tag/digest/repo validation, and post-deploy check of both
     `UpdateStatus.State` and `@sha256:` digest.
   - **Kubernetes / Argo CD (6B):** Bump `newTag` + `digest` in
     `k8s/apps/overlays/<env>/kustomization.yaml` via PR (zero SSH / port 22).
   - **Static CDN / Edge (6C):** Deploy pure static `dist/` (Alibaba Cloud ESA,
     Cloudflare Pages, S3+CloudFront, etc.), purge cached entrypoints
     (`index.html`, `/version.json`), and verify `GET /version.json` before
     tagging.
6. **Confirm DB rollback safety:** Ensure accompanying schema migrations follow
   expand-and-contract (backward-compatible with at least the `N-1` app
   release).

## Verification

Before finishing any release-metadata or deployer change:
1. Lint any Swarm deploy script with `bash -n <script>` and `shellcheck -S warning <script>`.
2. Verify the deploy script rejects missing args, `latest`/`*-latest`, wrong prefixes, cross-repo refs, and malformed digests, and checks both `UpdateStatus.State` and `@sha256:` digest (via offline mocked test or inspection — report explicitly if not runtime-tested).
3. Confirm `/health` returns `version` without DB calls, `/ready` checks critical dependencies, and static frontends emit `/version.json` with relative `/api/*` paths.
4. Confirm zero plaintext secrets, real private IPs/hosts, `:latest` references, or `BUILD_ENV` backend bakes were introduced.
