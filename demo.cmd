@echo off
setlocal
cd /d "%~dp0"
set "CAMPUSDESK_PORT=3000"
set "CAMPUSDESK_ORIGIN=http://localhost:3000"
docker info >nul 2>&1
if errorlevel 1 (
  echo Start Docker Desktop in Linux containers mode, then try again.
  pause
  exit /b 1
)
if /i "%~1"=="stop" (
  docker compose -f compose.demo.yaml down
  exit /b
)
docker compose -f compose.demo.yaml up -d --build --wait
if errorlevel 1 (
  docker compose -f compose.demo.yaml logs --tail=20 init web reports
  echo Check Docker Desktop and make sure port 3000 is free.
  pause
  exit /b 1
)
echo CampusDesk is ready. Run demo.cmd stop to stop it.
start "" "%CAMPUSDESK_ORIGIN%"
