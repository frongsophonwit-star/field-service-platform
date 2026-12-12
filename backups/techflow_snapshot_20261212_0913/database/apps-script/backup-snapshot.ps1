$BackupDir = "backups\techflow_snapshot_$(Get-Date -Format 'yyyyMMdd_HHmm')"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
if (Test-Path "database") { Copy-Item "database" "$BackupDir\database" -Recurse -Force }
if (Test-Path "web--main\src\data") { Copy-Item "web--main\src\data" "$BackupDir\web_data" -Recurse -Force }
Write-Host "Backup completed: $BackupDir" -ForegroundColor Green
