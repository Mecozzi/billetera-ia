@echo off
rem Instalador de un clic de Billetera IA: descarga (o actualiza) el proyecto, lo compila y
rem lo deja arrancando solo al prender la compu. Doble clic y listo.
setlocal
title Instalando Billetera IA
set "DESTINO=%USERPROFILE%\billetera-ia"

where node >nul 2>nul || (
  echo Falta Node.js. Se abre la pagina de descarga: instala la version LTS y volve a ejecutar este instalador.
  start https://nodejs.org/es/download
  pause
  exit /b 1
)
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

powershell -NoProfile -ExecutionPolicy Bypass -File "%DESTINO%\windows\instalar.ps1" || goto error
echo.
pause
exit /b 0

:error
echo.
echo Algo fallo. Copia lo que aparece arriba y pasaselo a Claude.
pause
exit /b 1
