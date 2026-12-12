param(
  [Parameter(Mandatory = $true)]
  [string]$ProdUrl,

  [Parameter(Mandatory = $true)]
  [string]$DevUrl,

  [string]$ProdApiKey = $env:GAS_PROD_API_KEY,
  [string]$DevApiKey = $env:GAS_DEV_API_KEY,
  [string]$EventId = ("smoke-" + [guid]::NewGuid().ToString())
)

$ErrorActionPreference = 'Stop'
$failures = 0

function Write-TestResult {
  param(
    [string]$Name,
    [bool]$Passed,
    [string]$Detail
  )

  if ($Passed) {
    Write-Host ("PASS - {0}: {1}" -f $Name, $Detail) -ForegroundColor Green
  } else {
    Write-Host ("FAIL - {0}: {1}" -f $Name, $Detail) -ForegroundColor Red
    $script:failures++
  }
}

function Invoke-GasGet {
  param(
    [string]$Url,
    [string]$ApiKey
  )

  $separator = if ($Url.Contains('?')) { '&' } else { '?' }
  $headers = @{}
  if ($ApiKey) {
    $headers['X-GAS-API-Key'] = $ApiKey
  }
  return Invoke-RestMethod -Uri ($Url.TrimEnd('/') + $separator + 'action=health') -Method Get -Headers $headers
}

function Invoke-GasPost {
  param(
    [string]$Url,
    [string]$ApiKey,
    [hashtable]$Payload
  )

  $separator = if ($Url.Contains('?')) { '&' } else { '?' }
  $headers = @{
    'X-GAS-API-Key' = $ApiKey
  }
  $body = $Payload | ConvertTo-Json -Depth 10
  return Invoke-RestMethod -Uri ($Url.TrimEnd('/') + $separator + 'action=append') -Method Post -Headers $headers -ContentType 'application/json' -Body $body
}

try {
  $prodHealth = Invoke-GasGet -Url $ProdUrl -ApiKey $ProdApiKey
  Write-TestResult -Name 'PROD health' -Passed ($null -ne $prodHealth) -Detail 'GET action=health'
} catch {
  Write-TestResult -Name 'PROD health' -Passed $false -Detail $_.Exception.Message
}

try {
  $devHealth = Invoke-GasGet -Url $DevUrl -ApiKey $DevApiKey
  Write-TestResult -Name 'DEV health' -Passed ($null -ne $devHealth) -Detail 'GET action=health'
} catch {
  Write-TestResult -Name 'DEV health' -Passed $false -Detail $_.Exception.Message
}

$tenantLockPayload = @{
  action = 'append'
  tenant_id = 'org-main-dev'
  sheet = '05_attendance_log'
  event_id = ("tenant-lock-" + [guid]::NewGuid().ToString())
  record = @{
    event_type = 'SMOKE_TENANT_LOCK'
  }
}

try {
  $tenantLockResponse = Invoke-GasPost -Url $ProdUrl -ApiKey $ProdApiKey -Payload $tenantLockPayload
  $tenantRejected = (
    $tenantLockResponse.ok -eq $false -or
    $tenantLockResponse.error -or
    $tenantLockResponse.rejected -eq $true
  )
  Write-TestResult -Name 'PROD tenant lock' -Passed $tenantRejected -Detail 'org-main-dev ต้องถูกปฏิเสธ'
} catch {
  $statusCode = $null
  if ($_.Exception.Response) {
    $statusCode = [int]$_.Exception.Response.StatusCode
  }
  $rejectedByServer = $statusCode -ge 400
  Write-TestResult -Name 'PROD tenant lock' -Passed $rejectedByServer -Detail (
    if ($rejectedByServer) { 'server returned HTTP rejection' } else { $_.Exception.Message }
  )
}

$appendPayload = @{
  action = 'append'
  tenant_id = 'org-main-dev'
  sheet = '05_attendance_log'
  event_id = $EventId
  record = @{
    event_type = 'SMOKE_ATTENDANCE'
    occurred_at = (Get-Date).ToUniversalTime().ToString('o')
  }
}

try {
  Invoke-GasPost -Url $DevUrl -ApiKey $DevApiKey -Payload $appendPayload
  $secondAppend = Invoke-GasPost -Url $DevUrl -ApiKey $DevApiKey -Payload $appendPayload
  $deduplicated = (
    $secondAppend.deduplicated -eq $true -or
    $secondAppend.data.deduplicated -eq $true
  )
  Write-TestResult -Name 'append-only idempotency' -Passed $deduplicated -Detail 'event_id ซ้ำต้องได้ deduplicated: true'
} catch {
  Write-TestResult -Name 'append-only idempotency' -Passed $false -Detail $_.Exception.Message
}

if ($failures -gt 0) {
  Write-Host ("Smoke test failed: {0} failure(s)" -f $failures) -ForegroundColor Red
  exit 1
}

Write-Host 'Smoke test passed: 4/4 checks' -ForegroundColor Green
exit 0
