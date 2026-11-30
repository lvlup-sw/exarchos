$ErrorActionPreference = 'Stop'
$targets = @(
    (Join-Path $env:EXARCHOS_PROOF_ROOT 'clean/package/dist/bin/exarchos.exe'),
    (Join-Path $env:EXARCHOS_PROOF_ROOT 'upgrade/package/dist/bin/exarchos.exe'),
    (Get-Command node.exe -CommandType Application).Source,
    (Get-Command git.exe -CommandType Application).Source
)
$group = 'Exarchos offline proof ' + [guid]::NewGuid().ToString()
try {
    foreach ($program in $targets) {
        New-NetFirewallRule -DisplayName $group -Group $group -Program $program -Direction Outbound -Action Block | Out-Null
    }
    & node tools/release/native-release-proof.mjs verify
    if ($LASTEXITCODE -ne 0) { throw "Offline proof failed ($LASTEXITCODE)" }
} finally {
    Get-NetFirewallRule -Group $group -ErrorAction SilentlyContinue | Remove-NetFirewallRule
}
