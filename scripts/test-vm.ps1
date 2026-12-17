[CmdletBinding()]
param(
    [string]$Driver = "$HOME\plugins\vm-testing\skills\vm-testing\scripts\vm-test.ps1",
    [string]$Vsix,
    [switch]$CheckInput
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifest = Get-Content -LiteralPath "$root\package.json" -Raw -Encoding UTF8 | ConvertFrom-Json
if (!$Vsix) { $Vsix = "$root\releases\$($manifest.name)-$($manifest.version).vsix" }
$package = Get-Item -LiteralPath $Vsix -ErrorAction Stop
if ($package.Extension -ne '.vsix') { throw 'Expected a built VSIX' }
if (!(& $Driver -Action Start | ConvertFrom-Json).ready) { throw 'Guest not ready' }
if ($CheckInput) { & $Driver -Action CheckInput }
$id = "$($manifest.publisher).$($manifest.name)"
& $Driver -Action DesktopScript -Source "$PSScriptRoot\vm-guest.ps1" -Files $package.FullName -Arguments @($id, $manifest.version) -TimeoutSec 240
