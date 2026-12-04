@echo off
cd /d "%~dp0"
call npm install --no-audit --no-fund > npm-install.log 2>&1
echo DONE_EXIT=%ERRORLEVEL% >> npm-install.log
