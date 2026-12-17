# Run only through test-vm.ps1 on an isolated Windows desktop.
param([string]$ExtensionId, [string]$Version)
$ErrorActionPreference = 'Stop'
if (!$env:VMTEST_INPUT -or [Diagnostics.Process]::GetCurrentProcess().SessionId -le 0) { throw 'Guest desktop required' }
$vsix = @(Get-ChildItem -LiteralPath $env:VMTEST_INPUT -Filter '*.vsix' -File)
if ($vsix.Count -ne 1) { throw 'Expected one VSIX' }
$code = @("$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe", "$env:ProgramFiles\Microsoft VS Code\Code.exe") |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (!$code) { throw 'VS Code missing' }
$cli = Join-Path (Split-Path -Parent $code) 'bin\code.cmd'
$profileDir = "$PSScriptRoot\profile"
$extensions = "$PSScriptRoot\extensions"
$fixture = "meo-$([guid]::NewGuid().ToString('N')).md"
$file = Join-Path $PSScriptRoot $fixture
[IO.File]::WriteAllText($file, '# VM smoke test')
[void][IO.Directory]::CreateDirectory("$profileDir\User")
[IO.File]::WriteAllText("$profileDir\User\settings.json", '{"update.mode":"none","extensions.autoUpdate":false,"extensions.autoCheckUpdates":false,"workbench.startupEditor":"none","workbench.editorAssociations":{"*.md":"meoEnhanced.editor"}}')
$options = @("--user-data-dir=$profileDir", "--extensions-dir=$extensions")
$localVsix = "$PSScriptRoot\candidate.vsix"
Copy-Item -LiteralPath $vsix[0].FullName -Destination $localVsix
$install = & $cli --install-extension $localVsix --force @options --disable-updates
if ($LASTEXITCODE) { throw "VSIX installation failed ($LASTEXITCODE) $install" }
$installed = & $cli --list-extensions --show-versions @options --disable-updates
if ($LASTEXITCODE -or "$ExtensionId@$Version" -notin $installed) { throw "Expected $ExtensionId@$Version. CLI reported $installed. Install output $install" }
[IO.File]::Delete($localVsix)
$launch = Start-Process -FilePath $code -ArgumentList ($options + @('--new-window','--skip-welcome','--skip-release-notes','--disable-workspace-trust',$file)) -PassThru
try {
    $until = [datetime]::UtcNow.AddSeconds(95)
    do {
        Start-Sleep -Milliseconds 500
        $launch.Refresh()
        if ($launch.HasExited) { throw 'Isolated editor exited during startup' }
        if (!$launch.MainWindowHandle -or !$launch.MainWindowTitle.Contains($fixture)) { continue }
        $logs = Get-ChildItem -LiteralPath "$profileDir\logs" -Recurse -Filter 'exthost.log' -File
        $activated = $logs | Select-String -SimpleMatch "_doActivateExtension $ExtensionId," | Select-Object -First 1
        if ($activated) { break }
    } while ([datetime]::UtcNow -lt $until)
    if (!$activated) { throw 'Missing named Markdown window or extension activation request in fresh logs' }
    Start-Sleep -Seconds 3
    $launch.Refresh()
    if ($launch.HasExited -or !$launch.MainWindowTitle.Contains($fixture) -or !$launch.Responding) { throw 'Markdown window not responsive' }
    if ($logs | Select-String -SimpleMatch "Activating extension '$ExtensionId' failed") { throw 'Extension activation failed' }
    [pscustomobject]@{
        extension = $ExtensionId; version = $Version; markdownWindow = $true
        activationRequest = $activated.Line.Trim(); codeVersion = (Get-Item -LiteralPath $code).VersionInfo.ProductVersion
        os = [Environment]::OSVersion.VersionString
    }
} finally {
    if (!$launch.HasExited -and (!$launch.CloseMainWindow() -or !$launch.WaitForExit(20000))) { throw 'Isolated editor did not exit cleanly' }
}
