$ErrorActionPreference = 'Stop'
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if ($nodeCommand) {
    $executable = $nodeCommand.Source
} else {
    $runtimePackages = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending
    foreach ($runtimePackage in $runtimePackages) {
        $candidate = Join-Path $runtimePackage.InstallLocation 'dependencies\node\bin\node.exe'
        if (Test-Path -LiteralPath $candidate) {
            $executable = $candidate
            break
        }
    }
}
if (!$executable) { throw 'Node.js or the installed Codex desktop runtime is required.' }
& $executable (Join-Path $PSScriptRoot 'preview.cjs') --open
exit $LASTEXITCODE
