@echo off
TITLE RideWatch — Multi-Service Windows Launcher
COLOR 0B

echo ===============================================================================
echo            RIDEWATCH: AI TRAFFIC ENFORCEMENT & ANPR PLATFORM
echo                     (Windows Multi-Process Launcher)
echo ===============================================================================
echo.
echo [1/3] Starting RideWatch Node.js Core Backend on Port 5000...
start "RideWatch Core Backend (Port 5000)" cmd /k "cd /d %~dp0Backend && npm start"

timeout /t 3 /nobreak > nul

echo [2/3] Starting RideWatch Python ML Inference Service on Port 5001...
start "RideWatch Python ML Service (Port 5001)" cmd /k "cd /d %~dp0ML && python app.py"

timeout /t 3 /nobreak > nul

echo [3/3] Starting RideWatch React Admin Dashboard on Port 3000...
start "RideWatch React Dashboard (Port 3000)" cmd /k "cd /d %~dp0Frontend && npm run dev"

echo.
echo ===============================================================================
echo   All 3 Services Launched in Separate Windows!
echo.
echo   - Frontend Portal:    http://localhost:3000
echo   - Node.js Backend:    http://localhost:5000
echo   - Python ML Service:  http://localhost:5001
echo.
echo   Default Credentials for Viva Demo:
echo   - Super Admin:       admin    / Admin@123
echo   - Reviewing Admin:   reviewer / Review@123
echo   - Read-Only Auditor: auditor  / Audit@123
echo ===============================================================================
pause
