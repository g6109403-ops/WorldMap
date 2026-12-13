# Installation de WorldMap : dépendances, compilation, raccourcis
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host '== WorldMap : installation ==' -ForegroundColor Cyan
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host 'Node.js est introuvable. Installez Node.js 24 ou plus récent depuis https://nodejs.org puis relancez.' -ForegroundColor Red
  exit 1
}
$major = [int]((node -p "process.versions.node.split('.')[0]").Trim())
if ($major -lt 24) {
  Write-Host "Node.js $major détecté : la version 24 ou plus récente est requise." -ForegroundColor Red
  exit 1
}

Write-Host '1/3 Installation des dépendances…'
npm install --no-fund --no-audit
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host "2/3 Compilation de l'interface…"
npx vite build
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host '3/3 Création des raccourcis…'
& (Join-Path $PSScriptRoot 'install-shortcuts.ps1')

Write-Host ''
Write-Host 'WorldMap est installé. Lancez-le depuis le raccourci du Bureau ou du menu Démarrer.' -ForegroundColor Green
Write-Host "Vos données sont stockées dans : $env:APPDATA\WorldMap"
