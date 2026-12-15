# Descarga Node.js 22 (win-x64, zip oficial de nodejs.org), verifica el SHA-256 y lo deja en -Destino.
param([Parameter(Mandatory = $true)][string]$Destino)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$base = 'https://nodejs.org/dist/latest-v22.x'
$sumas = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content -split "`n"
$linea = $sumas | Where-Object { $_ -match 'node-v22\.[\d.]+-win-x64\.zip$' } | Select-Object -First 1
if (-not $linea) { throw 'No encontre el zip de Node 22 en nodejs.org' }
$hash, $archivo = ($linea.Trim() -split '\s+')
$tmp = Join-Path $env:TEMP $archivo
Invoke-WebRequest "$base/$archivo" -OutFile $tmp -UseBasicParsing
if ((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLower() -ne $hash.ToLower()) { Remove-Item $tmp; throw 'El hash del zip de Node no coincide' }
$extraer = Join-Path $env:TEMP 'billetera-node'
if (Test-Path $extraer) { Remove-Item $extraer -Recurse -Force }
Expand-Archive $tmp -DestinationPath $extraer
if (Test-Path $Destino) { Remove-Item $Destino -Recurse -Force }
Move-Item (Join-Path $extraer ($archivo -replace '\.zip$', '')) $Destino
Remove-Item $tmp, $extraer -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Node $(& "$Destino\node.exe" -v) listo en $Destino"
