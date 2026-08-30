$files = Get-ChildItem 'G:\BaiduNetdiskDownload\*.doc'
foreach ($f in $files) { Write-Output ("FOUND: " + $f.FullName + " (" + $f.Length + " bytes)") }
$f = $files | Where-Object { $_.Name -match 'doc$' } | Select-Object -First 1
if ($f) {
    $b = [System.IO.File]::ReadAllBytes($f.FullName)
    Write-Output (($b[0..15] | ForEach-Object { $_.ToString('X2') }) -join ' ')
    Write-Output ([System.Text.Encoding]::ASCII.GetString($b[0..15]))
}
