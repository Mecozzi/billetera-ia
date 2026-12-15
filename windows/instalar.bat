@echo off
rem Instalador de un clic de Billetera IA: descarga (o actualiza) el proyecto, lo compila y
rem lo deja arrancando solo al prender la compu. Doble clic y listo.
setlocal
title Instalando Billetera IA
set "DESTINO=%USERPROFILE%\billetera-ia"

rem Node.js 22 o mas nuevo (la base cifrada lo necesita). Si falta o es viejo, se instala la version LTS con winget.
set "NODE_OK="
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node" 2^>nul') do if %%v GEQ 22 set "NODE_OK=1"
if not defined NODE_OK (
  echo Instalando Node.js LTS con winget ^(puede pedir permiso de administrador: toca "Si"^)...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
)
for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node" 2^>nul') do if %%v GEQ 22 set "NODE_OK=1"
if not defined NODE_OK (
  echo No se pudo instalar Node.js 22. Se abre la pagina de descarga: instala la version LTS y volve a ejecutar este instalador.
  start https://nodejs.org/es/download
  pause
  exit /b 1
)
set "PATH=%ProgramFiles%\nodejs;%PATH%"
node -v

where git >nul 2>nul || (
  echo Falta Git. Se abre la pagina de descarga: instalalo y volve a ejecutar este instalador.
  start https://git-scm.com/download/win
  pause
  exit /b 1
)

if exist "%DESTINO%\.git" (
  echo Actualizando Billetera IA en %DESTINO% ...
  git -C "%DESTINO%" pull --ff-only || goto error
  rem Si un intento anterior quedo a medias, se reinstalan las dependencias desde cero.
  if exist "%DESTINO%\node_modules\better-sqlite3-multiple-ciphers" if not exist "%DESTINO%\dist" rmdir /s /q "%DESTINO%\node_modules"
) else (
  echo Descargando Billetera IA en %DESTINO% ...
  git clone https://github.com/Mecozzi/billetera-ia "%DESTINO%" || goto error
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%DESTINO%\windows\instalar.ps1" || goto error
echo.
pause
exit /b 0

:error
echo.
echo Algo fallo. Copia lo que aparece arriba y pasaselo a Claude.
pause
exit /b 1
