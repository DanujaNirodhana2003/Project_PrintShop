@echo off
echo =========================================
echo       Starting Print Shop System         
echo =========================================
echo.
echo [1/2] Starting Node.js Backend + Cloudflare Tunnel...
echo      (Cloudflare URL will appear in the backend window)
start "Print Shop Backend" cmd.exe /k "cd /d D:\Project_printout\backend && node server.js"

echo [2/2] Waiting for server to start, then launching Dashboard...
timeout /t 5 >nul

start "Print Shop Dashboard" cmd.exe /c "cd /d D:\Project_printout\desktop && npm start"

echo.
echo =========================================
echo  Done! The Dashboard QR code will auto-
echo  update to the Cloudflare URL in ~10s.
echo =========================================
timeout /t 4 >nul
