# LabFlow Local Backup - Task Scheduler Registration
# Right-click -> "Run with PowerShell"

Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force

$TaskName = "LabFlow-Backup"
$BatFile  = "C:\dev\lab_handover\backup-local\labflow-backup.bat"
$LogFile  = "C:\dev\lab_handover\backup-local\backup-log.txt"
$RunAt    = "01:00"

# Delete existing task if any
schtasks /Delete /TN $TaskName /F 2>$null

# Register task via schtasks.exe
$result = schtasks /Create /TN $TaskName /TR "cmd.exe /c `"$BatFile`" >> `"$LogFile`" 2>&1" /SC DAILY /ST $RunAt /RL HIGHEST /F 2>&1

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "SUCCESS: Task registered!" -ForegroundColor Green
    Write-Host "  Task name : $TaskName"
    Write-Host "  Run time  : Daily at $RunAt"
    Write-Host "  Bat file  : $BatFile"
    Write-Host "  Log file  : $LogFile"
    Write-Host ""
    Write-Host "To test now, run:" -ForegroundColor Yellow
    Write-Host "  schtasks /Run /TN `"$TaskName`""
} else {
    Write-Host ""
    Write-Host "FAILED. Error:" -ForegroundColor Red
    Write-Host $result
}

Write-Host ""
Write-Host "Press any key to close..."
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
