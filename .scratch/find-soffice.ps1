$paths = @(
    'C:\Program Files\LibreOffice\program\soffice.exe',
    'C:\Program Files (x86)\LibreOffice\program\soffice.exe',
    'C:\Program Files\WPS Office\*\office6\wps.exe'
)
foreach ($p in $paths) { Get-Item $p -ErrorAction SilentlyContinue | ForEach-Object { Write-Output $_.FullName } }
$cmd = Get-Command soffice -ErrorAction SilentlyContinue
if ($cmd) { Write-Output $cmd.Source }
Get-ChildItem 'C:\Program Files' -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'office|wps|libre' } | ForEach-Object { Write-Output $_.FullName }
