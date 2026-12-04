# 바탕화면에 "법규 검토" 아이콘(바로가기)을 만든다. 처음 한 번만 실행하면 된다.
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop '법규 검토.lnk'
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$s.Arguments = '"' + (Join-Path $PSScriptRoot 'launcher.vbs') + '"'
$s.WorkingDirectory = Split-Path -Parent $PSScriptRoot
$s.IconLocation = (Join-Path $PSScriptRoot 'app.ico') + ',0'
$s.Description = '건축 법규 검토 체크리스트'
$s.Save()
Write-Host "바탕화면에 바로가기를 만들었습니다: $lnk"
