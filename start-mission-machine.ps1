# ApexOdds GH — Real-Time Dixon-Coles +EV Arbitrage & Odds Mission Machine
# One-click PowerShell launcher for both FastAPI Backend (8000) and Vite Terminal (5173)

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "=========================================================" -ForegroundColor Green
Write-Host "  ApexOdds GH — Real-Time Mission Machine Launcher v2.6  " -ForegroundColor Green
Write-Host "=========================================================" -ForegroundColor Green

$BackendPython = Join-Path $RootDir "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $BackendPython)) {
    Write-Host "Creating Python virtual environment and installing backend packages..." -ForegroundColor Yellow
    python -m venv (Join-Path $RootDir "backend\.venv")
    & $BackendPython -m pip install -r (Join-Path $RootDir "backend\requirements.txt")
}

Write-Host "[1/2] Starting FastAPI + WebSocket Mission Engine on http://localhost:8000 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RootDir\backend'; .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload"

Write-Host "[2/2] Starting Vite Mission Terminal UI on http://localhost:5173 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$RootDir\frontend'; npm run dev"

Write-Host ""
Write-Host "Mission Machine running!" -ForegroundColor Green
Write-Host "  -> Terminal UI : http://localhost:5173" -ForegroundColor White
Write-Host "  -> FastAPI Docs: http://localhost:8000/docs" -ForegroundColor White
Write-Host "  -> Odds JSON   : http://localhost:8000/api/v1/odds-matrix" -ForegroundColor White
