@echo off
echo =========================================
echo       Starting Print Shop System         
echo =========================================

echo.
echo [1/2] Starting Node.js Backend Server...
start "Print Shop Backend" cmd.exe /k "cd /d D:\Project_printout\backend && node server.js"

echo [2/2] Starting Electron Desktop Dashboard...
start "Print Shop Dashboard" cmd.exe /c "cd /d D:\Project_printout\desktop && npm start"

echo.
echo Both services have been launched! 
echo You can now close this window.
timeout /t 3 >nul
