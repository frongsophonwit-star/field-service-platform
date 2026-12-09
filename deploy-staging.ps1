$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$repoRoot = $PSScriptRoot
$firebaseProject = 'zinc-effort-sv0ns'
$diagHostingSite = 'zinc-effort-sv0ns-diag'
$requiredFiles = @(
  'web--main\public\_redirects',
  'staff-main\.dockerignore',
  'staff-main\Dockerfile',
  'field-diag-main\.dockerignore',
  'field-diag-main\Dockerfile',
  'field-diag-main\firebase.json',
  'scaner-obd2-main\firebase.json'
)

foreach ($relativePath in $requiredFiles) {
  $filePath = Join-Path $repoRoot $relativePath
  if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
    throw "Required deployment file is missing: $relativePath"
  }
  if (Test-Path -LiteralPath ($filePath + '.txt')) {
    throw "Unexpected .txt-suffixed deployment file found: $relativePath.txt"
  }
}

$npmCommand = (Get-Command npm.cmd -ErrorAction Stop).Source
$firebaseCommand = (Get-Command firebase.cmd -ErrorAction Stop).Source

function Invoke-CheckedCommand {
  param(
    [Parameter(Mandatory)][string]$FilePath,
    [Parameter(Mandatory)][string[]]$Arguments,
    [Parameter(Mandatory)][string]$WorkingDirectory
  )

  Push-Location -LiteralPath $WorkingDirectory
  try {
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "Command failed with exit code ${LASTEXITCODE}: $FilePath $($Arguments -join ' ')"
    }
  }
  finally {
    Pop-Location
  }
}

$gitStatus = & git -C $repoRoot status --porcelain
if ($LASTEXITCODE -ne 0) {
  throw 'Unable to inspect Git working tree.'
}
if ($gitStatus) {
  throw 'Commit the intended changes and ensure the working tree is clean before running this deployment script.'
}

$scanerDirectory = Join-Path $repoRoot 'scaner-obd2-main'
$diagDirectory = Join-Path $repoRoot 'field-diag-main'

Invoke-CheckedCommand -FilePath $npmCommand -Arguments @('install', '--legacy-peer-deps', '--no-package-lock') -WorkingDirectory $scanerDirectory
Invoke-CheckedCommand -FilePath $npmCommand -Arguments @('run', 'build') -WorkingDirectory $scanerDirectory
Invoke-CheckedCommand -FilePath $npmCommand -Arguments @('install', '--legacy-peer-deps', '--no-package-lock') -WorkingDirectory $diagDirectory
Invoke-CheckedCommand -FilePath $npmCommand -Arguments @('run', 'build') -WorkingDirectory $diagDirectory

$branch = (& git -C $repoRoot branch --show-current).Trim()
if (($LASTEXITCODE -ne 0) -or (-not $branch)) {
  throw 'Unable to determine the current Git branch.'
}
Invoke-CheckedCommand -FilePath 'git' -Arguments @('-C', $repoRoot, 'push', 'origin', $branch) -WorkingDirectory $repoRoot

$siteListJson = & $firebaseCommand hosting:sites:list --json --project $firebaseProject
if ($LASTEXITCODE -ne 0) {
  throw "Unable to list Firebase Hosting sites for project $firebaseProject."
}
try {
  $siteList = ($siteListJson -join [Environment]::NewLine) | ConvertFrom-Json
}
catch {
  throw "Firebase CLI returned invalid JSON while listing Hosting sites: $($_.Exception.Message)"
}
if (($siteList.status -ne 'success') -or ($null -eq $siteList.result.sites)) {
  throw "Firebase CLI returned an unsuccessful or incomplete Hosting site list for project $firebaseProject."
}

$diagSitePath = "projects/$firebaseProject/sites/$diagHostingSite"
$diagSiteExists = @($siteList.result.sites | Where-Object { $_.name -eq $diagSitePath }).Count -gt 0
if (-not $diagSiteExists) {
  Invoke-CheckedCommand -FilePath $firebaseCommand -Arguments @(
      'hosting:sites:create',
      $diagHostingSite,
      '--project',
      $firebaseProject
    ) -WorkingDirectory $repoRoot
}

Invoke-CheckedCommand -FilePath $firebaseCommand -Arguments @(
    'target:apply',
    'hosting',
    'diag',
    $diagHostingSite,
    '--project',
    $firebaseProject
  ) -WorkingDirectory $diagDirectory

Invoke-CheckedCommand -FilePath $firebaseCommand -Arguments @(
    'deploy',
    '--only',
    'hosting',
    '--project',
    $firebaseProject
  ) -WorkingDirectory $scanerDirectory

Invoke-CheckedCommand -FilePath $firebaseCommand -Arguments @(
    'deploy',
    '--only',
    'hosting:diag',
    '--project',
    $firebaseProject
  ) -WorkingDirectory $diagDirectory
