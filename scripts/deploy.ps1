param(
  [switch]$SkipMigrations,
  [switch]$SkipFunctions
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

if (-not $SkipMigrations) {
  Write-Host '=== Applying pending migrations ==='
  cmd /c "echo y | npx supabase db push"
  if ($LASTEXITCODE -ne 0) { throw 'db push failed' }
}

if (-not $SkipFunctions) {
  $functions = Get-ChildItem -LiteralPath (Join-Path $root 'supabase\functions') -Directory |
    Where-Object { $_.Name -ne '_shared' } |
    ForEach-Object { $_.Name }
  foreach ($f in $functions) {
    Write-Host "=== Deploying function: $f ==="
    npx supabase functions deploy $f
    if ($LASTEXITCODE -ne 0) { throw "Failed to deploy $f" }
  }
}

Write-Host 'Deploy complete.'