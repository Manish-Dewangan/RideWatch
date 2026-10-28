# RideWatch Multi-Service Launcher (PowerShell)
$RepoRoot = $PSScriptRoot

Write-Host "===============================================================================" -ForegroundColor Cyan
Write-Host "           RIDEWATCH: AI TRAFFIC ENFORCEMENT & ANPR PLATFORM" -ForegroundColor Cyan
Write-Host "                       (Windows Multi-Process Launcher)" -ForegroundColor Cyan
Write-Host "===============================================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "[1/3] Starting RideWatch Node.js Core Backend on http://localhost:5000..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RepoRoot\Backend'; npm start"

Start-Sleep -Seconds 3

Write-Host "[2/3] Starting RideWatch Python ML Service on http://localhost:5001..." -ForegroundColor Magenta
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RepoRoot\ML'; python app.py"

Start-Sleep -Seconds 3

Write-Host "[3/3] Starting RideWatch React Frontend on http://localhost:3000..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RepoRoot\Frontend'; npm run dev"

Write-Host ""
Write-Host "All 3 services successfully launched!" -ForegroundColor Cyan
Write-Host "  Frontend Dashboard: http://localhost:3000"
Write-Host "  Backend Core API:   http://localhost:5000"
Write-Host "  Python ML Engine:   http://localhost:5001"
