$ErrorActionPreference = 'Stop'
$helper = Join-Path $env:EXARCHOS_PROOF_ROOT 'testgen-windows-x64.exe'
$digest = (Get-FileHash $helper -Algorithm SHA512).Hash.ToLowerInvariant()
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$targets = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)

function Add-FirewallProgram([string]$Path) {
    [void]$targets.Add([IO.Path]::GetFullPath($Path))
}

foreach ($scenario in @('clean', 'upgrade')) {
    foreach ($name in @('remit.exe', 'exarchos.exe')) {
        Add-FirewallProgram (Join-Path $env:EXARCHOS_PROOF_ROOT "$scenario/package/dist/bin/$name")
    }
}
Add-FirewallProgram (Join-Path $env:EXARCHOS_PROOF_ROOT "clean/home/.remit/testgen/$version/$digest/testgen-windows-x64.exe")

foreach ($name in @('node.exe', 'git.exe', 'gh.exe', 'glab.exe', 'az.exe')) {
    foreach ($command in @(Get-Command -Name $name -CommandType Application -All -ErrorAction SilentlyContinue)) {
        Add-FirewallProgram $command.Source
        if ($name -eq 'git.exe') {
            # Git for Windows PATH shims launch a separate Git binary. The
            # reported helper directory locates both that binary and HTTP helpers.
            $execPath = & $command.Source --exec-path
            if ($LASTEXITCODE -ne 0 -or $execPath -isnot [string] -or -not $execPath) {
                throw "Cannot locate the Git executable behind $($command.Source)"
            }
            foreach ($relative in @('../../bin/git.exe', 'git-remote-http.exe', 'git-remote-https.exe')) {
                $program = [IO.Path]::GetFullPath((Join-Path $execPath $relative))
                if (Test-Path -LiteralPath $program -PathType Leaf) {
                    Add-FirewallProgram $program
                }
            }
        }
    }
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
