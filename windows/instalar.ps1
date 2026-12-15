# Instala Billetera IA para que arranque sola al prender la compu y crea un acceso directo en el escritorio.
# Uso (desde la carpeta del proyecto):  powershell -ExecutionPolicy Bypass -File windows\instalar.ps1
$ErrorActionPreference = 'Stop'
$carpeta = Split-Path -Parent $PSScriptRoot
Set-Location $carpeta

Write-Host 'Billetera IA - instalacion' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'No encuentro Node.js. Instalalo desde https://nodejs.org (version 22 LTS) y volve a correr este script.' }
# Primera vez: crea .env con una clave de cifrado aleatoria (256 bits). Si ya existe, no se toca.
if (-not (Test-Path '.env')) { Copy-Item '.env.example' '.env' }
if (-not (Select-String -Path '.env' -Pattern '^DB_ENCRYPTION_KEY=.+' -Quiet)) {
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $clave = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
  $contenido = (Get-Content '.env' -Raw) -replace '(?m)^DB_ENCRYPTION_KEY=.*$', "DB_ENCRYPTION_KEY=$clave"
  Set-Content '.env' $contenido -NoNewline -Encoding UTF8
  Write-Host 'Se genero una clave de cifrado nueva en .env.' -ForegroundColor Yellow
  Write-Host 'IMPORTANTE: guarda una copia del archivo .env en un lugar seguro. Sin esa clave los datos no se pueden recuperar.' -ForegroundColor Yellow
}

# Si ya estaba corriendo (actualizacion), se detiene para poder reemplazar los archivos.
& (Join-Path $PSScriptRoot 'detener.ps1')
Write-Host '1/3 Instalando dependencias y compilando...'
# --ignore-scripts: la base cifrada ya trae el binario para Windows; sin esto npm intenta
# compilarla y pide Visual Studio con C++. Solo esbuild necesita su script de instalacion.
npm install --no-audit --no-fund --ignore-scripts
if ($LASTEXITCODE -ne 0) { throw 'Fallo npm install' }
npm rebuild esbuild
node -e "new (require('better-sqlite3-multiple-ciphers'))(':memory:').close()"
if ($LASTEXITCODE -ne 0) { throw 'La base cifrada no carga en esta compu' }
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Fallo la compilacion' }
Push-Location web
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'Fallo npm install del dashboard' }
npm run build
if ($LASTEXITCODE -ne 0) { Pop-Location; throw 'Fallo la compilacion del dashboard' }
Pop-Location

Write-Host '2/3 Creando accesos directos...'
$vbs = Join-Path $carpeta 'windows\billetera.vbs'
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'
$shell = New-Object -ComObject WScript.Shell

# Inicio automatico: arranca en segundo plano al iniciar sesion, sin abrir el navegador.
$inicio = Join-Path ([Environment]::GetFolderPath('Startup')) 'Billetera IA.lnk'
$lnk = $shell.CreateShortcut($inicio)
$lnk.TargetPath = $wscript
$lnk.Arguments = "`"$vbs`" /fondo"
$lnk.WorkingDirectory = $carpeta
$lnk.Description = 'Inicia Billetera IA en segundo plano'
$lnk.Save()

# Escritorio: abre el dashboard (y lo arranca si no estaba corriendo).
$escritorio = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Billetera IA.lnk'
$lnk = $shell.CreateShortcut($escritorio)
$lnk.TargetPath = $wscript
$lnk.Arguments = "`"$vbs`""
$lnk.WorkingDirectory = $carpeta
$lnk.IconLocation = "$env:WINDIR\System32\shell32.dll,43"
$lnk.Description = 'Abre Billetera IA'
$lnk.Save()

Write-Host '3/3 Iniciando...'
Start-Process -FilePath $wscript -ArgumentList "`"$vbs`""

Write-Host ''
Write-Host 'Listo. Desde ahora Billetera IA arranca sola al prender la compu.' -ForegroundColor Green
Write-Host 'Para abrirla, usa el acceso directo "Billetera IA" del escritorio.'
Write-Host "Logs: $carpeta\logs\billetera.log"
if (-not (Select-String -Path '.env' -Pattern '^ANTHROPIC_API_KEY=.+' -Quiet)) {
  Write-Host ''
  Write-Host 'El chat y la lectura de tickets estan desactivados hasta que pongas ANTHROPIC_API_KEY en .env (despues reinicia la compu o usa windows\detener.ps1 y el acceso directo).' -ForegroundColor Yellow
}
