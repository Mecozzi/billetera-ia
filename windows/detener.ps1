# Detiene Billetera IA (vuelve a arrancar sola la proxima vez que prendas la compu, o con el acceso directo).
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -like '*dist\iniciar.js*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Write-Host 'Billetera IA detenida.'
