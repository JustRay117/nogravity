---
name: github-workflow
description: Designs, scaffolds, audits, and refactors security-first 3-stage GitHub Actions CI/CD pipelines (.github/workflows/*.yml), Dependabot configs (.github/dependabot.yml), time-bounded .trivyignore files, and local CI parity scripts (scripts/ci-local.sh) across Docker Swarm, Kubernetes + Argo CD GitOps, and static CDN/edge SPAs. Use when creating, parallelizing, hardening, or migrating GitHub Actions build/scan/deploy workflows, adding Dependabot, or setting up local pre-push security checks.
---

# Security-First 3-Stage GitHub Actions CI/CD (`/github-workflow`)

Apply this skill whenever creating, auditing, parallelizing, or migrating a
GitHub Actions CI/CD workflow (`.github/workflows/workflow.yml`), Dependabot
configuration (`.github/dependabot.yml`), `.trivyignore`, or local pre-push
parity script (`scripts/ci-local.sh`).

- For full copy-ready templates (3-stage `.github/workflows/workflow.yml`,
  Adapters 3A/3B/3C, `.github/dependabot.yml`, `.trivyignore`, and
  `scripts/ci-local.sh`), read [references/WORKFLOW.md](./references/WORKFLOW.md).
- Pair cleanly with the sibling skills rather than duplicating their rules:
  - **`/dockerize`** owns Dockerfile authoring/hardening, `.dockerignore`,
    entrypoints, Compose, and local container smoke tests.
  - **`/release-versioning`** owns release tag/digest identity, OCI/`APP_VERSION`
    metadata, `/health` + `/ready` + `/version.json`, Swarm `deploy-<service>.sh`,
    and rollback / expand-and-contract DB migration contracts.

## Pipeline Architecture (3 Stages — Build Once, Promote Digest)

1. **Stage 1 (Parallel Security & Quality Gates — fail fast before any build):**
   - `scan-secrets-iac`: TruffleHog full history + Trivy IaC/Dockerfile `config` scan.
   - `scan-sast`: Opengrep language security ruleset.
   - `scan-deps`: Stack transitive dependency vulnerability audit.
   - `test` *(optional)*: Stack unit tests if a test suite exists.
2. **Stage 2 (`build-and-push` — build once, scan image, push immutable digest):**
   - Fail-fast registry login **first** (`if: github.event_name != 'pull_request'`).
   - Deterministic tag `v<YYYY.MM.DD>.<run_number>-<short_sha>` from commit date.
   - Local Buildx build (`load: true`, `push: false`, GHA cache, **no `BUILD_ENV`**).
   - Trivy container image CVE gate (`HIGH,CRITICAL`, `ignore-unfixed: true`, `exit-code: "1"`).
   - Push via Buildx (`push: true`, `sbom: true`, `provenance: mode=max`) -> export
     non-secret `release_tag`, `image_ref` (`<repo>:<tag>@sha256:<digest>`), and `image_digest`.
3. **Stage 3 (Independent Delivery Adapters + Post-Verify Git Tag):**
   - **3A (Docker Swarm SSH):** SHA-pinned `appleboy/ssh-action` (`fingerprint` + `script_stop: true`) calling `<deployer-dir>/deploy-<service>.sh "$IMAGE_REF"`.
   - **3B (Kubernetes + Argo CD GitOps, zero port 22):** update `k8s/apps/overlays/<env>/kustomization.yaml` (direct commit on `dev`, PR on `staging`/`production`).
   - **3C (Static CDN / Edge SPA):** replace Stage 2 Docker build with static `dist/` + `/version.json` build; upload, purge entrypoints, verify `GET /version.json`.
   - Push annotated Git tag **only after** deploy verification passes; write `$GITHUB_STEP_SUMMARY`.

## Hard Rules

1. **Least-privilege permissions & cloud-hosted runners:** Top-level
   `permissions: { contents: read }`. Grant `contents: write` only on the job
   that pushes tags or commits to the same repo. Never use self-hosted GitHub
   Actions runners on production hosts (`ubuntu-latest` only).
2. **Default to Docker Hub & avoid cross-job secret masking:** Default to
   **Docker Hub (`<org>/<app>`)** unless the repo or user explicitly specifies
   another registry (e.g. GHCR/ECR). Store `IMAGE_REPO` in plain workflow `env:`
   or a Repository/Org Variable (`vars.IMAGE_REPO`), **never** derived from
   `secrets.*` — GitHub Actions blanks any job output containing a secret value.
   *(Note: top-level workflow `env:` resolves repo/org `vars.*`, not
   Environment-scoped `vars.*`.)*
3. **No shell injection & pinned supply chain:** Never interpolate `${{ ... }}`
   directly inside `run:` or `script:` blocks — always pass via `env:` / `envs:`.
   Pin third-party Actions to full 40-char commit SHAs with `# vX.Y.Z` comments
   (never `@main`; Dependabot updates SHA pins automatically). Pin Opengrep
   binary version + SHA-256 and pin `opengrep-rules` to a commit SHA in prod.
4. **Immutability & PR safety:** Never bake `BUILD_ENV` into backend images,
   never push/deploy `:latest` or `*-latest`, never `git tag -f` / `git push -f`
   deployed prod tags, and guard login/push/deploy jobs with
   `github.event_name != 'pull_request'`.
5. **Safe concurrency & zero-SSH K8s:** Per-environment
   `concurrency: { group: deploy-<env>, cancel-in-progress: false }` +
   `environment: <env>` (with required reviewers on `production`). Kubernetes
   deploys use GitOps PRs only (zero inbound port 22).

## Stack Parameterization Matrix (Stage 1)

| Stack | Opengrep Ruleset (`opengrep-rules/`) | `scan-deps` (Transitive Audit) | Optional `test` Gate | Dependabot Ecosystem |
| --- | --- | --- | --- | --- |
| **.NET (C#)** | `csharp/lang/security` | `dotnet restore` + `dotnet list <sln-or-csproj> package --vulnerable --include-transitive` (fail if empty or `High\|Critical`) | `dotnet test --no-restore --configuration Release` | `nuget` |
| **Node / TS / SPA** | `javascript/lang/security`, `typescript/lang/security` | `npm ci` + `npm audit --audit-level=high` *(or `pnpm audit`)* | `npm test` (headless) | `npm` |
| **Python** | `python/lang/security` | `pip-audit` *(or `uv`)* | `pytest` | `pip` |
| **Go** | `go/lang/security` | `govulncheck ./...` | `go test ./...` | `gomod` |
| **Rust** | `rust/lang/security` | `cargo audit` | `cargo test` | `cargo` |
| **Java** | `java/lang/security` | `trivy fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 .` | `mvn test` / `./gradlew test` | `maven` / `gradle` |
| **PHP / Laravel** | `php/lang/security` | `composer audit --abandoned=report` (fail on high/critical) | `php artisan test` | `composer` |

## Hard-Won Gotchas

- **Opengrep Linux binary name:** Use `opengrep_linux_x86` (not `opengrep_manylinux_x86`, which 404s).
- **TruffleHog full history:** Use `fetch-depth: 0`, `--results=verified,unknown` (catches internal/custom keys), and `base: ${{ github.event_name == 'pull_request' && github.event.pull_request.base.sha || '' }}`.
- **`.NET` audit exit `0` trap:** `dotnet list ... --vulnerable --include-transitive` exits `0` even with CVEs — capture output, fail on empty output or zero `.sln`/`.slnx`/`.csproj` targets, and fail on `High|Critical`.
- **`.trivyignore` safety:** Only pass `trivyignores: .trivyignore` when the file exists (keep a header-only `.trivyignore` or omit the option). Every ignored CVE must have a reason comment and expiry (`CVE-YYYY-NNNNN exp:YYYY-MM-DD`) and only cover unpatchable base OS libs (never app-layer CVEs).
- **Exclude non-app folders:** Skip `graphify-out`, `ansible`, `scripts`, `deployer`, `docs`, `work` in Trivy `config` (`skip-dirs`) and Opengrep (`--exclude`).
- **Adapter 3B (`kustomize`):** Do not assume `kustomize` is pre-installed on `ubuntu-latest` — install a pinned `kustomize` release or update `kustomization.yaml` via pre-installed `yq`.
- **Dependabot LTS pinning:** Group `github-actions` updates into one weekly PR and add `ignore` (`version-update:semver-major`) for LTS runtimes/base images.

## Procedure

1. **Inspect the target repo first:** Detect stack, existing `.github/workflows/*`, test suite, branching model, target delivery adapter (**3A Swarm**, **3B K8s + Argo CD**, or **3C Static CDN/Edge**), and timezone preference (`UTC` default or `vars.RELEASE_TZ`).
2. **Scaffold/update `.github/workflows/workflow.yml`** from [references/WORKFLOW.md](./references/WORKFLOW.md) using the matching Stage 1 stack cells and Stage 3 adapter(s).
3. **Scaffold companion files** (only if missing or requested; never silently overwrite):
   - `.github/dependabot.yml` (grouped Actions + stack ecosystem + Docker with LTS major ignores).
   - `.trivyignore` (header-only template with expiry rule).
   - `scripts/ci-local.sh` (local pre-push parity: Hadolint, TruffleHog, pinned Opengrep, transitive dep audit, Trivy `config` + `image`, cleanup trap; ensure `scripts/scan_output.txt` is gitignored).
   - Target delivery adapter files per `/release-versioning`.

## Verification

Before finishing any workflow or companion-file change:
1. **YAML syntax:** Parse `.github/workflows/*.yml` and `.github/dependabot.yml` (`python3 -c 'import yaml, sys; yaml.safe_load(open(sys.argv[1]))' <file>`; also run `actionlint` if installed).
2. **Permissions & PR safety:** Confirm top-level `contents: read`, `contents: write` only on tag/PR jobs, and `github.event_name != 'pull_request'` on login/push/deploy.
3. **Zero masking / injection / mutability bugs:** Confirm no job `outputs:` derives from `secrets.*`, zero raw `${{ ... }}` inside `run:`/`script:`, zero `:latest` or `BUILD_ENV` bakes, zero `git tag -f`, and `@sha256:` digest validation before deploy.
4. **Supply-chain pins:** Confirm third-party Actions are SHA-pinned (or clearly marked for pinning before prod) and Opengrep binary + rules are pinned.
5. **Script lint:** Run `bash -n` and `shellcheck -S warning` on `scripts/ci-local.sh` and any deploy script.
