$ErrorActionPreference = 'Stop'
$helper = Join-Path $env:EXARCHOS_PROOF_ROOT 'testgen-windows-x64.exe'
$digest = (Get-FileHash $helper -Algorithm SHA512).Hash.ToLowerInvariant()
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$targets = @(
    (Join-Path $env:EXARCHOS_PROOF_ROOT 'clean/package/dist/bin/exarchos.exe'),
    (Join-Path $env:EXARCHOS_PROOF_ROOT 'upgrade/package/dist/bin/exarchos.exe'),
    (Get-Command node.exe -CommandType Application).Source,
    (Get-Command git.exe -CommandType Application).Source,
    (Join-Path $env:EXARCHOS_PROOF_ROOT "clean/home/.exarchos/testgen/$version/$digest/testgen-windows-x64.exe")
)
foreach ($forge in @('gh.exe', 'glab.exe', 'az.exe')) {
    $command = Get-Command $forge -CommandType Application -ErrorAction SilentlyContinue
    if ($null -ne $command) { $targets += $command.Source }
}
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
