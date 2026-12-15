# Quita el inicio automatico y el acceso directo, y detiene Billetera IA. NO borra tus datos (billetera.db).
# Uso:  powershell -ExecutionPolicy Bypass -File windows\desinstalar.ps1
$carpeta = Split-Path -Parent $PSScriptRoot
Remove-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'Billetera IA.lnk') -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Billetera IA.lnk') -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like '*dist\iniciar.js*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Write-Host "Listo. Tus datos siguen en $carpeta\billetera.db" -ForegroundColor Green
