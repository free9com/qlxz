$src = Get-ChildItem 'G:\BaiduNetdiskDownload\*.doc' | Where-Object { $_.Length -eq 35840 } | Select-Object -First 1
if (-not $src) { Write-Output 'NOT FOUND'; exit 1 }
Copy-Item $src.FullName 'g:\code\qlxz2026-08-15\.scratch\shenpidan.doc' -Force
Write-Output 'COPIED'
