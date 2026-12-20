# Build in a new directory without modifying the installed CLI, PATH or permissions.
# Requires Git, VS 2022 Build Tools and the Windows SDK (x64 TlbImp).
param([string]$SourceDirectory)
$ErrorActionPreference = 'Stop'
$revision = 'e05e76bd8ad1e4aeedc973cbb2748b1545a4ad5f' # Wangnov/skydive-cli v0.3.0
$hashes = @{
    'Client.cs'    = '5144c7c2257d3b381528b5e6bd0ba958e316cbfeed42422299a88def68e55cd1'
    'Native.cs'    = 'f2637a64ffd4af406ddaabf7b01d9eb2c3ab5b59add3e846891c2da32799fd6b'
    'Program.cs'   = 'e321ae474ad9d20b423735d5a6ae5991f016fd228431635a9f2621321f922001'
    'TaskStore.cs' = '48b9fbba49191b4ffde96ba4245db4b82fa8bc3e0f429f9144aab9f5e86d163e'
    'Tests.cs'     = '539e704b13047379d5ab90a7b33859c5ce0c27b40782492a58b636df0f22b7b0'
    'Ticket.cs'    = 'bec7c4e9ba25fd0978276b12a8f2626f89da4733b51fa6521aebd91c13cb5d09'
}
$tools = ${env:ProgramFiles(x86)}
$csc = "$tools\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\Roslyn\csc.exe"
$importer = "$tools\Microsoft SDKs\Windows\v7.0A\bin\x64\TlbImp.exe"
$work = New-Item -Type Directory -Path (Join-Path $env:TEMP ('skydive-' + [guid]::NewGuid()))
if ($SourceDirectory) { $SourceDirectory = (Resolve-Path -LiteralPath $SourceDirectory).Path }
Push-Location $work.FullName
try {
    foreach ($name in $hashes.Keys) {
        if ($SourceDirectory) {
            Copy-Item -LiteralPath (Join-Path $SourceDirectory $name) -Destination $work.FullName
        } else {
            $url = "https://raw.githubusercontent.com/Wangnov/skydive-cli/$revision/windows/$name"
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $name
        }
        if ((Get-FileHash -LiteralPath $name).Hash -ne $hashes[$name]) { throw "Unexpected source: $name" }
    }
    git apply --whitespace=error "$PSScriptRoot\cli.patch"
    if ($LASTEXITCODE) { throw 'CLI patch failed' }
    Copy-Item -LiteralPath "$PSScriptRoot\Submission.cs", "$PSScriptRoot\SubmissionTests.cs" -Destination $work.FullName
    & $importer "$env:WINDIR\System32\UIAutomationCore.dll" /out:UIANative.dll /namespace:UIA /silent /machine:X64
    if ($LASTEXITCODE) { throw 'UI Automation import failed' }
    $argsForBuild = @('/nologo','/deterministic+','/optimize+','/platform:x64','/codepage:65001','/target:exe',
        '/link:UIANative.dll','/r:System.Security.dll','/r:System.Web.Extensions.dll',
        'Client.cs','Native.cs','Program.cs','TaskStore.cs','Ticket.cs','Submission.cs')
    & $csc @argsForBuild /out:tests.exe /main:Tests Tests.cs SubmissionTests.cs
    if ($LASTEXITCODE) { throw 'Test build failed' }
    & .\tests.exe
    if ($LASTEXITCODE) { throw 'Windows tests failed' }
    & $csc @argsForBuild /out:skydive-omp.exe
    if ($LASTEXITCODE) { throw 'CLI build failed' }
    Get-FileHash -LiteralPath .\skydive-omp.exe
} finally { Pop-Location }
