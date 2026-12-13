# Crée les raccourcis WorldMap sur le Bureau et dans le menu Démarrer
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$vbs = Join-Path $root 'WorldMap.vbs'
$icon = Join-Path $root 'client\public\icon.ico'
$shell = New-Object -ComObject WScript.Shell

$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) 'WorldMap.lnk'),
  (Join-Path ([Environment]::GetFolderPath('Programs')) 'WorldMap.lnk')
)
foreach ($lnkPath in $targets) {
  $lnk = $shell.CreateShortcut($lnkPath)
  $lnk.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
  $lnk.Arguments = '"' + $vbs + '"'
  $lnk.WorkingDirectory = $root
  $lnk.Description = 'WorldMap - carnet de voyage et carte de spots'
  if (Test-Path $icon) { $lnk.IconLocation = $icon }
  $lnk.Save()
  Write-Host "Raccourci créé : $lnkPath"
}
