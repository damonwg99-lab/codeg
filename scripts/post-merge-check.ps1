param(
  [string]$RepoRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$ExpectedVersion = ""
)

$ErrorActionPreference = "Stop"
Push-Location $RepoRoot
try {
  $failures = New-Object System.Collections.Generic.List[string]
  function Fail([string]$Message) {
    $script:failures.Add($Message)
    Write-Host "FAIL: $Message" -ForegroundColor Red
  }

  # 1. No leftover merge conflict markers.
  $git = Get-Command git -ErrorAction SilentlyContinue
  if ($git) {
    $conflictOutput = & git grep -n -E '^(<<<<<<< |=======$|>>>>>>> )' -- . ':!pnpm-lock.yaml' ':!src-tauri/Cargo.lock' 2>$null
    if ($LASTEXITCODE -eq 0) {
      Fail "Conflict markers found:`n$($conflictOutput -join "`n")"
    }
  } else {
    Fail "git not found on PATH"
  }

  # 2. Version consistency: package.json, tauri.conf.json, Cargo.toml [workspace.package].
  $packageVersion = (Get-Content "package.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
  $tauriVersion = (Get-Content "src-tauri/tauri.conf.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
  $cargoText = Get-Content "src-tauri/Cargo.toml" -Raw -Encoding UTF8
  $cargoMatch = [regex]::Match($cargoText, '(?ms)^\[workspace\.package\].*?^version\s*=\s*"([^"]+)"')
  $cargoVersion = if ($cargoMatch.Success) { $cargoMatch.Groups[1].Value } else { $null }

  Write-Host "versions: package.json=$packageVersion, tauri.conf.json=$tauriVersion, Cargo.toml=$cargoVersion"
  if (-not $packageVersion -or $packageVersion -ne $tauriVersion -or $packageVersion -ne $cargoVersion) {
    Fail "Version mismatch across package.json / tauri.conf.json / src-tauri/Cargo.toml"
  }
  if ($ExpectedVersion -and $packageVersion -ne $ExpectedVersion) {
    Fail "Expected version $ExpectedVersion, got $packageVersion"
  }

  # 3. Fork-only i18n keys live under the top-level Platform namespace only.
  # (Parsed with node: Windows PowerShell's ConvertFrom-Json rejects the
  # upstream file's case-colliding top-level keys such as Browser/browser.)
  $node = Get-Command node -ErrorAction SilentlyContinue
  if ($node) {
    $i18nCheck = @'
const fs = require("fs");
const en = JSON.parse(fs.readFileSync("src/i18n/messages/en.json", "utf8"));
const get = (obj, path) => path.split(".").reduce((v, k) => (v && Object.prototype.hasOwnProperty.call(v, k) ? v[k] : undefined), obj);
const required = ["Platform.search.fileNameMatches", "Platform.search.contentMatches", "Platform.kb.tabLabel", "Platform.chat.mentionGroupContext"];
const legacy = ["Folder.search.fileNameMatches", "Folder.search.contentMatches", "Folder.auxPanel.tabs.knowledgeBase", "Folder.chat.messageInput.mentionGroupContext"];
const problems = [];
for (const key of required) if (typeof get(en, key) !== "string") problems.push("missing " + key);
for (const key of legacy) if (get(en, key) !== undefined) problems.push("still nested " + key);
if (problems.length) { console.error(problems.join("; ")); process.exit(1); }
'@
    $i18nOutput = $i18nCheck | & node -
    if ($LASTEXITCODE -ne 0) {
      Fail "Fork i18n namespace check failed: $($i18nOutput -join ' ')"
    }
  } else {
    Fail "node not found on PATH (required for i18n check)"
  }

  # 4. Fork seam files are present (catches accidental deletion during a merge).
  $requiredFiles = @(
    "src/contexts/platform-context.tsx",
    "src/components/platform/platform-shell-provider.tsx",
    "src/components/platform/workbench-overlay-split.tsx",
    "src/components/platform/workbench-platform-routes.tsx",
    "src/components/platform/use-platform-reference-search.ts",
    "src/components/workbench/workbench-overlay.tsx",
    "src/components/layout/right-panel-folder-scope.tsx",
    "src/components/layout/right-panel-scoped-actions.ts",
    "src/components/layout/aux-panel-git-log-scope.ts",
    "src-tauri/src/platform/project/git_ops.rs",
    "src-tauri/src/web/handlers/platform/git.rs",
    "src/contexts/platform-workbench-route-context.tsx",
    "src/hooks/use-platform-composer.ts",
    "src/lib/platform/routes.ts",
    "src/i18n/platform-i18n.test.ts",
    "src-tauri/src/platform/mod.rs",
    "src-tauri/src/web/router_platform.rs",
    "src-tauri/src/web/handlers/platform/mod.rs",
    "src-tauri/src/invoke_handler/group_platform.rs",
    "src-tauri/crates/codeg-db-schema/src/db/entities/platform_prelude.rs",
    "src-tauri/crates/codeg-db-schema/src/db/entities/platform_project.rs"
  )
  foreach ($file in $requiredFiles) {
    if (-not (Test-Path $file)) { Fail "Missing fork seam file: $file" }
  }

  # 5. Fork marker count sanity check.
  # Key fork seams live inside upstream-owned files; make sure a later merge
  # didn't silently revert them to upstream-only implementations.
  $requiredSeams = @(
    @{ Path = "src/components/workbench/workbench-overlay.tsx"; Needle = "WorkbenchOverlaySplit" },
    @{ Path = "src/components/workbench/workbench-content.tsx"; Needle = "PLATFORM_WORKBENCH_ROUTES" },
    @{ Path = "src/app/workspace/layout.tsx"; Needle = "PlatformShellProvider" }
  )
  foreach ($seam in $requiredSeams) {
    if (-not (Test-Path $seam.Path)) {
      Fail "Missing fork seam file: $($seam.Path)"
      continue
    }
    if (-not (Select-String -Path $seam.Path -SimpleMatch -Pattern $seam.Needle -Quiet)) {
      Fail "Fork seam missing in $($seam.Path): expected $($seam.Needle)"
    }
  }

  $markers = & git grep -h '\[ai-platform\]' -- src src-tauri 2>$null
  $markerCount = @($markers).Count
  Write-Host "[ai-platform] markers: $markerCount"
  if ($markerCount -lt 20) {
    Fail "Too few [ai-platform] markers ($markerCount); fork seams may have been lost"
  }

  if ($failures.Count -gt 0) {
    Write-Host "`nPost-merge check FAILED ($($failures.Count) issue(s))." -ForegroundColor Red
    exit 1
  }
  Write-Host "`nPost-merge check passed." -ForegroundColor Green
} finally {
  Pop-Location
}
