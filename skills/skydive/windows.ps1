# This relay stays unelevated. Its only client is the child launched below.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$name = 'omp-skydive-' + [Guid]::NewGuid().ToString('N')
# Only the current account on this machine may connect to this transient pipe.
$user = [Security.Principal.WindowsIdentity]::GetCurrent().User
$network = [Security.Principal.SecurityIdentifier]::new('S-1-5-2')
$acl = [IO.Pipes.PipeSecurity]::new()
$acl.AddAccessRule([IO.Pipes.PipeAccessRule]::new($network, 'FullControl', 'Deny'))
$acl.AddAccessRule([IO.Pipes.PipeAccessRule]::new($user, 'FullControl', 'Allow'))
$pipe = [IO.Pipes.NamedPipeServerStream]::new($name, 'InOut', 1, 'Byte', 'Asynchronous', 0, 0, $acl)

# Send fixed code at launch, never a script path or task text. The elevated side
# connects once, cannot be impersonated by the relay, and opens no listener.
$worker = @'
$ErrorActionPreference = 'Stop'
$client = [IO.Pipes.NamedPipeClientStream]::new('.', 'PIPE_NAME', 'InOut', 'Asynchronous', 'Anonymous')
$client.Connect(5000)
try {
    $reader = [IO.StreamReader]::new($client)
    $writer = [IO.StreamWriter]::new($client)
    $writer.AutoFlush = $true
    # Load exactly the bytes checked here. Don't launch a replaceable executable
    # or load a user-writable .exe.config on later requests.
    $bytes = [IO.File]::ReadAllBytes("$HOME\.local\bin\skydive-omp.exe")
    $hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-', '')
    if ($hash -ne 'e2fdbe8588b56b5fcfc5b478b8cf905f413a54ec0a0b666533e87dc95ad0995c') {
        $writer.WriteLine('{"state":"untrusted_cli"}')
        return
    }
    $entry = [Reflection.Assembly]::Load($bytes).EntryPoint
    $writer.WriteLine('{"state":"connected"}')
    while ($true) {
        $read = $reader.ReadLineAsync()
        if (!$read.Wait(900000) -or $null -eq $read.Result) { break }
        $line = $read.Result
        if ($line -eq 'status') {
            $arguments = [string[]]@('status')
        } elseif ($line.StartsWith('run ') -and $line.Length -le 4300) {
            $task = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Substring(4)))
            if (!$task -or $task.Length -gt 800 -or $task.StartsWith('-') -or $task -match '[\p{Cc}\u2028\u2029]') { break }
            $arguments = [string[]]@('run', $task)
        } else { break }
        # Invoke Main with literal arguments. No shell evaluation of client data.
        $buffer = [IO.StringWriter]::new()
        [Console]::SetOut($buffer)
        $null = $entry.Invoke($null, (,$arguments))
        $writer.WriteLine($buffer.ToString().Trim())
    }
} finally { $client.Dispose() }
'@

try {
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($worker.Replace('PIPE_NAME', $name)))
    $pending = $pipe.WaitForConnectionAsync()
    Start-Process -FilePath "$PSHOME\powershell.exe" -Verb RunAs -WindowStyle Hidden `
        -WorkingDirectory $PSHOME -ArgumentList "-NoProfile -NonInteractive -MTA -EncodedCommand $encoded"
    if (!$pending.Wait(10000)) { throw 'Skydive helper did not connect' }
    $reader = [IO.StreamReader]::new($pipe)
    $writer = [IO.StreamWriter]::new($pipe)
    $writer.AutoFlush = $true
    [Console]::WriteLine($reader.ReadLine())
    while ($null -ne ($line = [Console]::ReadLine())) {
        $writer.WriteLine($line)
        $reply = $reader.ReadLine()
        if ($null -eq $reply) { break }
        [Console]::WriteLine($reply)
    }
} catch {
    [Console]::WriteLine('{"state":"helper_unavailable"}')
} finally { $pipe.Dispose() }
