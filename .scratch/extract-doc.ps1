$ErrorActionPreference = 'Stop'
$src = 'G:\BaiduNetdiskDownload\设备外协维修改造任务审批单工单.doc'
$dst = 'g:\code\qlxz2026-08-15\.scratch\审批单样表.txt'
$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
    $doc = $word.Documents.Open($src, $false, $true)
    $doc.SaveAs2($dst, 2)
    $doc.Close($false)
    Write-Output 'OK'
} finally {
    $word.Quit()
}
