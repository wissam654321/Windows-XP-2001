@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
    echo Node.js est requis mais n'est pas installe.
    echo Installez Node.js depuis https://nodejs.org/
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo npm est introuvable.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installation des dependances...
    if exist "package-lock.json" (
        call npm ci --legacy-peer-deps
    ) else (
        call npm install --legacy-peer-deps
    )
    if errorlevel 1 (
        echo Impossible d'installer les dependances.
        pause
        exit /b 1
    )
)

start "Serveur Bureau Virtuel XP" cmd /k "npm run dev"

set /a tentatives=0
:attendre
set /a tentatives+=1
curl.exe -fsS "http://localhost:3000" >nul 2>&1
if not errorlevel 1 goto ouvrir
if %tentatives% GEQ 60 goto erreur
timeout /t 1 /nobreak >nul
goto attendre

:ouvrir
start "" "http://localhost:3000"
exit /b 0

:erreur
echo Le serveur ne repond pas sur http://localhost:3000.
echo Verifiez la fenetre du serveur pour voir l'erreur.
pause
exit /b 1
