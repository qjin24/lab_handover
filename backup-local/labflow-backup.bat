@echo off
echo LabFlow Backup Starting...
echo.

set SERVER_URL=http://172.1.2.191/api/backup
set LOCAL_DIR=C:\dev\lab_handover\backup-local\copies

if not exist "%LOCAL_DIR%" mkdir "%LOCAL_DIR%"

:: Get today's date via PowerShell
for /f %%a in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm"') do set STAMP=%%a

set OUTFILE=%LOCAL_DIR%\labflow-%STAMP%.json

echo Downloading from %SERVER_URL%...
powershell -NoProfile -Command "Invoke-WebRequest -Uri '%SERVER_URL%' -OutFile '%OUTFILE%' -TimeoutSec 10"

if exist "%OUTFILE%" (
    echo OK: saved as labflow-%STAMP%.json
) else (
    echo FAILED: could not download from server.
    echo Check that LabFlow server is running at %SERVER_URL%
)

echo.
echo Done. Location: %LOCAL_DIR%
pause
