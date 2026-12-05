@echo off
setlocal
title Hostlive - Development Server
cd /d "%~dp0"
if errorlevel 1 goto :failed
if not exist package.json (
    echo package.json tidak ditemukan.
    goto :failed
)
if not exist .env.local (
    echo File .env.local belum tersedia.
    goto :failed
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo Node.js atau npm tidak ditemukan.
    goto :failed
)
if not exist node_modules\next\package.json (
    echo Dependencies belum terinstal. Jalankan npm ci terlebih dahulu.
    goto :failed
)
powershell.exe -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { exit 1 } else { exit 0 }"
if errorlevel 1 (
    echo Port 3000 sudah dipakai. Cek http://localhost:3000 terlebih dahulu.
    goto :failed
)
echo Pastikan MySQL Laragon sudah berjalan.
echo Hostlive: http://localhost:3000
echo Buka alamat tersebut setelah muncul Ready.
call npm.cmd run dev -- --port 3000
set "RESULT=%ERRORLEVEL%"
echo Server Hostlive berhenti ^(exit code %RESULT%^).
pause
exit /b %RESULT%
:failed
pause
exit /b 1
