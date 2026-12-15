@echo off
rem Instalador de un clic de Billetera IA: descarga (o actualiza) el proyecto, lo compila y
rem lo deja arrancando solo al prender la compu. Doble clic y listo.
setlocal
title Instalando Billetera IA
set "DESTINO=%USERPROFILE%\billetera-ia"

where git >nul 2>nul || (
  echo Falta Git. Se abre la pagina de descarga: instalalo y volve a ejecutar este instalador.
  start https://git-scm.com/download/win
  pause
  exit /b 1
)

if exist "%DESTINO%\.git" (
  echo Actualizando Billetera IA en %DESTINO% ...
  git -C "%DESTINO%" pull --ff-only || goto error
) else (
  echo Descargando Billetera IA en %DESTINO% ...
  git clone https://github.com/Mecozzi/billetera-ia "%DESTINO%" || goto error
)

rem Node.js 22 propio de la app (portable, sin permisos de administrador). Se usa la 22 y no la
rem ultima porque la base cifrada trae binarios precompilados para esa version.
set "NODEDIR=%DESTINO%\.node"
if not exist "%NODEDIR%\node.exe" (
  echo Descargando Node.js 22 portable para Billetera IA...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%DESTINO%\windows\node-portable.ps1" -Destino "%NODEDIR%" || goto error
)
set "PATH=%NODEDIR%;%PATH%"
node -v
rem Si un intento anterior quedo a medias, se reinstalan las dependencias desde cero.
if exist "%DESTINO%\node_modules" if not exist "%DESTINO%\dist\iniciar.js" rmdir /s /q "%DESTINO%\node_modules"

powershell -NoProfile -ExecutionPolicy Bypass -File "%DESTINO%\windows\instalar.ps1" || goto error
echo.
pause
exit /b 0

:error
echo.
echo Algo fallo. Copia lo que aparece arriba y pasaselo a Claude.
pause
exit /b 1
