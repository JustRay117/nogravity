# Security-First 3-Stage GitHub Actions Reference

Copy-ready templates for `.github/workflows/workflow.yml`,
`.github/dependabot.yml`, `.trivyignore`, and `scripts/ci-local.sh`.

- Pair with `/dockerize` for Dockerfile, `.dockerignore`, and Compose hardening.
- Pair with `/release-versioning` for OCI/`APP_VERSION` metadata, `/health` +
  `/ready` + `/version.json`, Swarm `deploy-<service>.sh`, and rollback rules.

---

## 1. Required GitHub Secrets & Repository Variables

### Secrets (least-privilege only)

| Secret | Scope | Purpose |
| --- | --- | --- |
| `REGISTRY_USER` | Repo | Docker Hub username/org by default (only omit if explicitly overriding to GHCR `github.actor`) |
| `REGISTRY_PASS` | Repo | Scoped **Read/Write** Docker Hub Access Token by default (never account password; only omit if explicitly overriding to GHCR `GITHUB_TOKEN`) |
| `SWARM_SSH_HOST`, `SWARM_SSH_USER`, `SWARM_SSH_KEY`, `SWARM_SSH_FINGERPRINT` *(+ optional `SWARM_SSH_PORT`)* | Environment (`dev`/`staging`/`production`) | **Adapter 3A (Swarm) only** — dedicated deploy key + verified host key fingerprint |
| `GITOPS_TOKEN` *(or GitHub App `APP_ID` + `APP_PRIVATE_KEY`)* | Repo / Env | **Adapter 3B (K8s + Argo CD) only** — scoped `contents: write` + `pull_requests: write` on `<gitops-repo>` |
| `EDGE_DEPLOY_TOKEN` *(or OIDC / scoped cloud key)* | Environment | **Adapter 3C (Static CDN/Edge) only** — scoped upload & cache-purge credential |

### Variables (non-secret — prevents GitHub cross-job secret masking!)

| Variable | Example | Purpose |
| --- | --- | --- |
| `IMAGE_REPO` | `myorg/backend-api` *(Docker Hub default)* | Repo/Org variable (not Environment-scoped if referenced in top-level `env:`) |
| `RELEASE_TZ` | `UTC` *(or team TZ, e.g. `Asia/Jakarta`)* | Timezone for commit-date portion of `RELEASE_TAG` |
| `DEPLOYER_DIR` | `/home/deploy/deployer` | **Adapter 3A only** — remote Swarm deploy script folder |
| `GITOPS_REPO` | `myorg/k8s-gitops` | **Adapter 3B only** — Argo CD manifest repository |

---

## 2. 3-Stage Workflow Template (`.github/workflows/workflow.yml`)

Example shown for a `.NET 10` backend (swap Stage 1 cells using the Stack
Parameterization Matrix in `SKILL.md` for Node/TS, Python, Go, Rust, Java, or
PHP). Before using in production:

1. Replace placeholder action version tags with full 40-char commit SHAs
   (keeping the `# vX.Y.Z` trailing comment so Dependabot updates them).
2. Pin `OPENGREP_VERSION`, `OPENGREP_SHA256`, and `OPENGREP_RULES_SHA`.
3. Set `vars.IMAGE_REPO` (Repo/Org variable) and required Secrets.

```yaml
name: Build & Deploy

on:
  push:
    branches: ["main"]
  # Uncomment when team uses PRs (login, push, and deploy jobs are already PR-safe):
  # pull_request:
  #   branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read

env:
  # Repo/Org variables only in top-level env (never derive IMAGE_REPO from secrets.*).
  IMAGE_REPO: ${{ vars.IMAGE_REPO || 'myorg/backend-service' }}
  RELEASE_TZ: ${{ vars.RELEASE_TZ || 'UTC' }}
  OPENGREP_VERSION: v1.2.1
  OPENGREP_SHA256: "<sha256-of-opengrep_linux_x86>"
  OPENGREP_RULES_SHA: "<40-char-opengrep-rules-commit-sha>"
  DOTNET_VERSION: "10.0.x"

jobs:
  # ==================== Stage 1: Parallel Security & Quality Gates ====================
  scan-secrets-iac:
    name: Scan Secrets & IaC (TruffleHog + Trivy)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository (full history for TruffleHog)
        uses: actions/checkout@v7 # pin to 40-char SHA in prod
        with:
          fetch-depth: 0

      - name: Secret scan (TruffleHog)
        uses: trufflesecurity/trufflehog@v3 # MUST pin to 40-char SHA in prod (never @main)
        with:
          path: ./
          base: ${{ github.event_name == 'pull_request' && github.event.pull_request.base.sha || '' }}
          head: HEAD
          extra_args: --results=verified,unknown

      - name: IaC & Dockerfile config scan (Trivy)
        uses: aquasecurity/trivy-action@v0.36.0 # pin to 40-char SHA in prod
        with:
          scan-type: config
          scan-ref: .
          skip-dirs: graphify-out,ansible,scripts,deployer,docs,work
          severity: HIGH,CRITICAL
          exit-code: "1"

  scan-sast:
    name: Scan SAST (Opengrep)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: SAST scan (Opengrep)
        run: |
          set -euo pipefail
          curl -fsSL -o /tmp/opengrep \
            "https://github.com/opengrep/opengrep/releases/download/${OPENGREP_VERSION}/opengrep_linux_x86"
          if [[ "$OPENGREP_SHA256" != "<"* ]]; then
            printf '%s  /tmp/opengrep\n' "$OPENGREP_SHA256" | sha256sum -c -
          fi
          chmod +x /tmp/opengrep
          git init -q /tmp/opengrep-rules
          git -C /tmp/opengrep-rules remote add origin https://github.com/opengrep/opengrep-rules.git
          if [[ "$OPENGREP_RULES_SHA" != "<"* ]]; then
            git -C /tmp/opengrep-rules fetch --depth 1 origin "$OPENGREP_RULES_SHA"
            git -C /tmp/opengrep-rules checkout -q FETCH_HEAD
          else
            git -C /tmp/opengrep-rules fetch --depth 1 origin main
            git -C /tmp/opengrep-rules checkout -q FETCH_HEAD
          fi
          /tmp/opengrep scan \
            --config /tmp/opengrep-rules/csharp/lang/security \
            --exclude "graphify-out" \
            --exclude "ansible" \
            --exclude "scripts" \
            --exclude "deployer" \
            --exclude "docs" \
            --exclude "work" \
            --severity ERROR \
            --error \
            .

  scan-deps:
    name: Audit Dependencies (Transitive CVEs)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: Setup .NET
        uses: actions/setup-dotnet@v6 # pin to 40-char SHA in prod
        with:
          dotnet-version: ${{ env.DOTNET_VERSION }}

      - name: Restore & transitive vulnerability audit
        run: |
          set -euo pipefail
          shopt -s nullglob
          TARGETS=( *.sln *.slnx )
          if [ "${#TARGETS[@]}" -eq 0 ]; then
            TARGETS=( *.csproj )
          fi
          if [ "${#TARGETS[@]}" -eq 0 ]; then
            echo "::error::No .sln, .slnx, or .csproj file found at repository root."
            exit 1
          fi
          for TARGET in "${TARGETS[@]}"; do
            echo "=== Auditing ${TARGET} ==="
            dotnet restore "$TARGET"
            OUT="$(dotnet list "$TARGET" package --vulnerable --include-transitive)"
            echo "$OUT"
            if [ -z "$OUT" ]; then
              echo "::error::Empty output from dotnet list for ${TARGET}"
              exit 1
            fi
            if echo "$OUT" | grep -qE "High|Critical"; then
              echo "::error::High or Critical NuGet vulnerabilities detected in ${TARGET}!"
              exit 1
            fi
          done

  # ==================== Stage 2: Build Once, Scan Image & Push Digest ====================
  build-and-push:
    name: Build, Trivy Image Scan & Push (Immutable Digest)
    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
    needs: [scan-secrets-iac, scan-sast, scan-deps]
    runs-on: ubuntu-latest
    outputs:
      release_tag: ${{ steps.version.outputs.release_tag }}
      image_ref: ${{ steps.ref.outputs.image_ref }}
      image_digest: ${{ steps.push.outputs.digest }}

    steps:
      # Fail fast on expired/bad registry credentials before spending time building
      - name: Log in to Docker Hub
        if: github.event_name != 'pull_request'
        uses: docker/login-action@v4 # pin to 40-char SHA in prod
        with:
          # Docker Hub is the default (no `registry:` needed).
          # Only override with `registry: ghcr.io` (or ECR/etc.) if explicitly requested.
          username: ${{ secrets.REGISTRY_USER }}
          password: ${{ secrets.REGISTRY_PASS }}

      - name: Checkout repository
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: Generate deterministic release tag
        id: version
        env:
          RUN_NUMBER: ${{ github.run_number }}
        run: |
          set -euo pipefail
          COMMIT_DATE="$(TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD)"
          SHORT_SHA="$(git rev-parse --short=7 HEAD)"
          RELEASE_TAG="v${COMMIT_DATE}.${RUN_NUMBER}-${SHORT_SHA}"
          echo "release_tag=${RELEASE_TAG}" >> "$GITHUB_OUTPUT"
          echo "Release tag: ${RELEASE_TAG}"

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v4 # pin to 40-char SHA in prod

      - name: Build environment-agnostic image locally (for Trivy scan)
        uses: docker/build-push-action@v7 # pin to 40-char SHA in prod
        with:
          context: .
          load: true
          push: false
          tags: local/scan:${{ steps.version.outputs.release_tag }}
          build-args: |
            APP_VERSION=${{ steps.version.outputs.release_tag }}
            GIT_SHA=${{ github.sha }}
            GIT_REPO=${{ github.server_url }}/${{ github.repository }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Container image CVE scan (Trivy)
        uses: aquasecurity/trivy-action@v0.36.0 # pin to 40-char SHA in prod
        with:
          image-ref: local/scan:${{ steps.version.outputs.release_tag }}
          scan-type: image
          format: table
          severity: HIGH,CRITICAL
          ignore-unfixed: true
          # Keep a header-only .trivyignore in the repo (or omit this line if unused)
          trivyignores: .trivyignore
          exit-code: "1"

      - name: Push scanned image with SBOM & provenance
        id: push
        if: github.event_name != 'pull_request'
        uses: docker/build-push-action@v7 # pin to 40-char SHA in prod
        with:
          context: .
          push: true
          sbom: true
          provenance: mode=max
          tags: ${{ env.IMAGE_REPO }}:${{ steps.version.outputs.release_tag }}
          build-args: |
            APP_VERSION=${{ steps.version.outputs.release_tag }}
            GIT_SHA=${{ github.sha }}
            GIT_REPO=${{ github.server_url }}/${{ github.repository }}
          cache-from: type=gha

      - name: Export immutable image reference
        id: ref
        if: github.event_name != 'pull_request'
        env:
          RELEASE_TAG: ${{ steps.version.outputs.release_tag }}
          DIGEST: ${{ steps.push.outputs.digest }}
        run: |
          set -euo pipefail
          if [[ ! "$DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]]; then
            echo "::error::Invalid or empty image digest: '${DIGEST}'"
            exit 1
          fi
          IMAGE_REF="${IMAGE_REPO}:${RELEASE_TAG}@${DIGEST}"
          echo "image_ref=${IMAGE_REF}" >> "$GITHUB_OUTPUT"
          echo "Immutable ref: ${IMAGE_REF}"

  # ==================== Stage 3A: Deploy to Docker Swarm & Tag ====================
  # Swap this job for Stage 3B (Kubernetes + Argo CD GitOps) without touching Stage 1 or 2.
  deploy-dev-swarm:
    name: Deploy to Dev (Swarm) & Tag
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: build-and-push
    runs-on: ubuntu-latest
    environment: dev
    concurrency:
      group: deploy-dev
      cancel-in-progress: false
    permissions:
      contents: write
    env:
      RELEASE_TAG: ${{ needs.build-and-push.outputs.release_tag }}
      IMAGE_REF: ${{ needs.build-and-push.outputs.image_ref }}
      DEPLOYER_DIR: ${{ vars.DEPLOYER_DIR || '/home/deploy/deployer' }}
      SERVICE_SCRIPT: deploy-backend_api.sh

    steps:
      - name: Deploy immutable digest to Swarm
        uses: appleboy/ssh-action@v1 # pin to 40-char SHA in prod
        with:
          host: ${{ secrets.SWARM_SSH_HOST }}
          port: ${{ secrets.SWARM_SSH_PORT || 22 }}
          username: ${{ secrets.SWARM_SSH_USER }}
          key: ${{ secrets.SWARM_SSH_KEY }}
          fingerprint: ${{ secrets.SWARM_SSH_FINGERPRINT }}
          script_stop: true
          envs: IMAGE_REF,DEPLOYER_DIR,SERVICE_SCRIPT
          script: |
            "${DEPLOYER_DIR}/${SERVICE_SCRIPT}" "${IMAGE_REF}"

      - name: Checkout repository (for annotated git tag)
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: Tag deployed commit (never force-overwrite)
        run: |
          set -euo pipefail
          git config user.name "github-actions[bot]"
          git config user.email "41898283+github-actions[bot]@users.noreply.github.com"
          if ! git rev-parse -q --verify "refs/tags/${RELEASE_TAG}" >/dev/null; then
            git tag -a "$RELEASE_TAG" -m "Deployed to dev: ${IMAGE_REF}"
            git push origin "refs/tags/${RELEASE_TAG}"
          fi

      - name: Summary
        env:
          COMMIT_SHA: ${{ github.sha }}
        run: |
          {
            echo "### Deployed \`${RELEASE_TAG}\` to \`dev\` (Swarm)"
            echo "| | |"
            echo "|---|---|"
            echo "| Image | \`${IMAGE_REF}\` |"
            echo "| Commit | \`${COMMIT_SHA}\` |"
          } >> "$GITHUB_STEP_SUMMARY"
```

---

## 3. Alternative Stage 3 Adapters

### Adapter 3B — Kubernetes + Argo CD GitOps (Zero Inbound Port 22)

Updates `k8s/apps/overlays/<env>/kustomization.yaml` using `yq` (pre-installed
on `ubuntu-latest`, avoiding unpinned `kustomize` installs) and opens a PR for
`staging`/`production` (or commits directly for `dev`):

```yaml
  deploy-k8s-production:
    name: Open Argo CD GitOps PR (production)
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: [build-and-push] # add deploy-staging when promoting sequentially
    runs-on: ubuntu-latest
    environment: production # configure required reviewers in GitHub Settings
    concurrency:
      group: deploy-production
      cancel-in-progress: false
    permissions:
      contents: read
    env:
      RELEASE_TAG: ${{ needs.build-and-push.outputs.release_tag }}
      IMAGE_REF: ${{ needs.build-and-push.outputs.image_ref }}
      IMAGE_DIGEST: ${{ needs.build-and-push.outputs.image_digest }}
      OVERLAY_FILE: k8s/apps/overlays/production/kustomization.yaml
    steps:
      - name: Checkout GitOps repo
        uses: actions/checkout@v7 # pin to 40-char SHA in prod
        with:
          repository: ${{ vars.GITOPS_REPO }}
          token: ${{ secrets.GITOPS_TOKEN }}

      - name: Pin immutable tag and digest in Kustomize overlay
        run: |
          set -euo pipefail
          test -f "$OVERLAY_FILE"
          yq -i '(.images[] | select(.name == strenv(IMAGE_REPO))).newTag = strenv(RELEASE_TAG)' "$OVERLAY_FILE"
          yq -i '(.images[] | select(.name == strenv(IMAGE_REPO))).digest = strenv(IMAGE_DIGEST)' "$OVERLAY_FILE"
          git diff --exit-code "$OVERLAY_FILE" && { echo "::error::No matching images[] entry for ${IMAGE_REPO} in ${OVERLAY_FILE}"; exit 1; } || true

      - name: Open GitOps Pull Request for Argo CD
        uses: peter-evans/create-pull-request@v7 # pin to 40-char SHA in prod
        with:
          token: ${{ secrets.GITOPS_TOKEN }}
          branch: release/${{ env.RELEASE_TAG }}
          title: "chore(prod): promote ${{ env.IMAGE_REPO }} to ${{ env.RELEASE_TAG }}"
          body: "Promotes verified immutable digest `${{ env.IMAGE_REF }}` from commit `${{ github.sha }}`."
          commit-message: "chore(prod): bump image to ${{ env.RELEASE_TAG }}"
```

*(Note: when using Adapter 3B without 3A, push the annotated Git tag on the
first verified environment promotion or via a post-sync workflow.)*

### Adapter 3C — Static Frontend SPA (CDN / Edge: ESA, Cloudflare Pages, S3+CloudFront)

Replace Stage 2 Docker build/push with:
1. Generate `RELEASE_TAG` (same commit-date formula), inject `APP_VERSION`,
   build pure static `dist/` with relative `/api/*` API paths, and write
   `dist/version.json` (`{"version":"<RELEASE_TAG>","revision":"<GIT_SHA>"}`).
2. Upload `dist/` to the CDN/edge origin using a scoped token/OIDC credential.
3. Purge cached entrypoints (`index.html`, `/version.json`).
4. Verify `curl -fsS "https://${SITE_HOST}/version.json"` matches `RELEASE_TAG`
   before pushing the annotated Git tag.

---

## 4. Companion File Templates

### `.github/dependabot.yml`

```yaml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
    groups:
      actions:
        patterns: ["*"]

  - package-ecosystem: "docker"
    directory: "/"
    schedule:
      interval: "weekly"
    ignore:
      # Block noisy major bumps on LTS base images; upgrade intentionally.
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]

  # Add the repo's stack ecosystem (nuget, npm, pip, gomod, cargo, maven, gradle, composer):
  - package-ecosystem: "nuget"
    directory: "/"
    schedule:
      interval: "weekly"
    ignore:
      - dependency-name: "Microsoft.*"
        update-types: ["version-update:semver-major"]
```

### `.trivyignore`

```text
# Time-bounded Trivy CVE ignores (unpatchable base OS libs ONLY — never app-layer CVEs).
# Required format:
#   # Reason why unpatchable + tracking link
#   CVE-YYYY-NNNNN exp:YYYY-MM-DD
```

### `scripts/ci-local.sh` (Local Pre-Push Parity — No Push, No Deploy)

Ensure `scripts/scan_output.txt` is listed in `.gitignore`.

```bash
#!/usr/bin/env bash
set -euo pipefail

# Local pre-push CI parity script (read-only scans + local image build, no push/deploy).
# Customize OPENGREP_RULESET and run_dep_audit() for your repo's stack.

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd -P)"
cd "$REPO_ROOT"

LOG_FILE="${SCRIPT_DIR}/scan_output.txt"
exec > >(tee "$LOG_FILE") 2>&1

CACHE_DIR="${HOME}/.cache/ci-local"
OPENGREP_VERSION="${OPENGREP_VERSION:-v1.2.1}"
OPENGREP_RULESET="${OPENGREP_RULESET:-csharp/lang/security}"
LOCAL_IMAGE="local-ci-scan:$(date +%s)-$$"

cleanup() {
  docker image rm -f "$LOCAL_IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

mkdir -p "$CACHE_DIR"

echo "=== 1/6 Hadolint ==="
if [ -f Dockerfile ]; then
  docker run --rm --pull=always -i hadolint/hadolint < Dockerfile
fi

echo "=== 2/6 TruffleHog (full git history) ==="
docker run --rm --pull=always -v "${REPO_ROOT}:/pwd:ro" \
  trufflesecurity/trufflehog:latest filesystem /pwd --results=verified,unknown --fail

echo "=== 3/6 Opengrep SAST ==="
OPENGREP_BIN="${CACHE_DIR}/opengrep-${OPENGREP_VERSION}"
if [ ! -x "$OPENGREP_BIN" ]; then
  curl -fsSL -o "$OPENGREP_BIN" \
    "https://github.com/opengrep/opengrep/releases/download/${OPENGREP_VERSION}/opengrep_linux_x86"
  chmod +x "$OPENGREP_BIN"
fi
RULES_DIR="${CACHE_DIR}/opengrep-rules"
if [ ! -d "${RULES_DIR}/.git" ]; then
  git clone --depth 1 https://github.com/opengrep/opengrep-rules.git "$RULES_DIR"
fi
"$OPENGREP_BIN" scan \
  --config "${RULES_DIR}/${OPENGREP_RULESET}" \
  --exclude "graphify-out" --exclude "ansible" --exclude "scripts" \
  --exclude "deployer" --exclude "docs" --exclude "work" \
  --severity ERROR --error .

echo "=== 4/6 Transitive Dependency Audit ==="
# Replace with your stack's transitive audit command from SKILL.md (e.g. npm audit, pip-audit, govulncheck).
echo "TODO: wire stack-specific transitive dependency audit here."

echo "=== 5/6 Trivy IaC / Dockerfile Config Scan ==="
docker run --rm --pull=always -v "${REPO_ROOT}:/src:ro" \
  aquasec/trivy:latest config /src \
  --skip-dirs /src/graphify-out,/src/ansible,/src/scripts,/src/deployer,/src/docs,/src/work \
  --severity HIGH,CRITICAL --exit-code 1

echo "=== 6/6 Local Docker Build + Trivy Image Scan ==="
if [ -f Dockerfile ]; then
  docker build --pull \
    --build-arg APP_VERSION=local-dev \
    --build-arg GIT_SHA="$(git rev-parse HEAD 2>/dev/null || echo unknown)" \
    --build-arg GIT_REPO=local \
    -t "$LOCAL_IMAGE" .
  TRIVY_ARGS=(image --severity "HIGH,CRITICAL" --ignore-unfixed --exit-code 1)
  if [ -f .trivyignore ]; then
    TRIVY_ARGS+=(--ignorefile /src/.trivyignore)
  fi
  docker run --rm --pull=always \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "${REPO_ROOT}:/src:ro" \
    aquasec/trivy:latest "${TRIVY_ARGS[@]}" "$LOCAL_IMAGE"
fi

echo "All local CI checks passed."
```
