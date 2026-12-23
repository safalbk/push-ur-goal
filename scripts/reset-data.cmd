@echo off
cd /d "%~dp0.."

echo This deletes all Push Ur Goal tasks, activities, attendance, and scores.
echo.
choice /C YN /M "Reset all data"
if errorlevel 2 (
  echo Reset cancelled.
  pause
  exit /b 0
)

node server\reset-data.js
if errorlevel 1 (
  echo.
  echo Reset failed.
) else (
  echo.
  echo All data has been reset. Refresh the website to see the empty app.
)

echo.
pause
