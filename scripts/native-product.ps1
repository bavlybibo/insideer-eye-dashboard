#requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Start','Status','Stop')][string]$Action,
    [Parameter(Mandatory)][string]$ConfigPath,
    [switch]$ValidateOnly,
    [switch]$RecoverDatabase
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if(-not $IsWindows){throw 'This native launcher is for Windows; use the existing Compose workflow on other platforms.'}
$configuration=Get-Content -Raw -LiteralPath $ConfigPath | ConvertFrom-Json
foreach($name in @('applicationRoot','nodeExecutable','runtimeDirectory','environmentDirectory')){
    $value=[string]$configuration.$name
    if([IO.Path]::GetFullPath($value) -cne $value){throw "Use an absolute $name path."}
}
$applicationRoot=[string]$configuration.applicationRoot
$nodeBinary=[string]$configuration.nodeExecutable
$stateDirectory=[string]$configuration.runtimeDirectory
$buildDirectory=if($configuration.PSObject.Properties.Name -contains 'buildDirectory'){[string]$configuration.buildDirectory}else{'.next'}
if($buildDirectory -notmatch '^\.next(?:-[a-z0-9-]+)?$'){throw 'Build directory must be a local Next.js output directory.'}
$port=[int]$configuration.port
if($port -lt 1024 -or $port -gt 65535){throw 'Invalid loopback application port.'}
$configurationHash=(Get-FileHash -LiteralPath $ConfigPath -Algorithm SHA256).Hash
$recordPath=Join-Path $stateDirectory 'runtime-state.json'
$ownerSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
function Private-Path([string]$Path){
    $security=Get-Acl -LiteralPath $Path
    if($security.GetOwner([Security.Principal.SecurityIdentifier]).Value -cne $ownerSid){throw 'Private runtime/environment path must belong to this Windows account.'}
    foreach($rule in $security.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin @($ownerSid,'S-1-5-18','S-1-5-32-544')){throw 'Private runtime/environment path grants access to another principal.'}
    }
}
$hostBootFileTime=(Get-CimInstance Win32_OperatingSystem -ErrorAction Stop).LastBootUpTime.ToUniversalTime().ToFileTimeUtc()
function Exact-Process($Record){
    # A pre-boot record cannot own a PID from this boot, even when that PID was reused.
    if([long]$Record.creationFileTime -lt $hostBootFileTime){return $null}
    try{$candidate=Get-Process -Id ([int]$Record.processId) -ErrorAction Stop}catch [Microsoft.PowerShell.Commands.ProcessCommandException]{return $null}
    if($candidate.StartTime.ToUniversalTime().ToFileTimeUtc().ToString() -cne [string]$Record.creationFileTime -or $candidate.Path -ine [string]$Record.executable){throw 'Process identity changed; refusing to control a reused PID.'}
    return $candidate
}
function Process-Record([string]$Role,[Diagnostics.Process]$Process){
    $created=$Process.StartTime.ToUniversalTime().ToFileTimeUtc().ToString()
    $deadline=[datetime]::UtcNow.AddSeconds(3)
    do {
        $current=Get-Process -Id $Process.Id -ErrorAction Stop
        if($current.StartTime.ToUniversalTime().ToFileTimeUtc().ToString() -cne $created){throw 'Process generation changed during startup recording.'}
        if($current.Path){
            $expected=if($Role -eq 'postgres'){Join-Path $configuration.postgres.binDirectory 'postgres.exe'}else{$nodeBinary}
            if($current.Path -ine $expected){throw 'Started process executable does not match its configured component.'}
            return @{role=$Role;processId=$current.Id;creationFileTime=$created;executable=$current.Path}
        }
        Start-Sleep -Milliseconds 25
    } while([datetime]::UtcNow -lt $deadline)
    if(-not $Process.HasExited){$Process.Kill()}
    throw 'Started process executable could not be recorded; its owned process was stopped.'
}
function Quote-Argument([string]$Value){
    if($Value -and $Value -notmatch '[\s"]'){return $Value}
    $result=[Text.StringBuilder]::new();$null=$result.Append('"');$slashes=0
    foreach($character in $Value.ToCharArray()){
        if($character -eq '\'){$slashes++;continue}
        if($character -eq '"'){$null=$result.Append('\',2*$slashes+1).Append('"')}else{$null=$result.Append('\',$slashes).Append($character)}
        $slashes=0
    }
    return $result.Append('\',2*$slashes).Append('"').ToString()
}
function Save-State($Value){
    $temporary=$recordPath+'.new'
    [IO.File]::WriteAllText($temporary,($Value|ConvertTo-Json -Depth 8),[Text.UTF8Encoding]::new($false))
    [IO.File]::Move($temporary,$recordPath,$true)
}
function Load-Environment{
    Private-Path ([string]$configuration.environmentDirectory)
    $file=Join-Path $configuration.environmentDirectory '.env.local'
    if(-not(Test-Path -LiteralPath $file -PathType Leaf)){throw 'Create a private .env.local from .env.example before startup.'}
    Private-Path $file
    foreach($name in @('.env','.env.local','.env.production','.env.production.local')){
        $candidate=Join-Path $configuration.environmentDirectory $name
        if(Test-Path -LiteralPath $candidate){Private-Path $candidate}
        if($applicationRoot -ine [string]$configuration.environmentDirectory -and (Test-Path -LiteralPath (Join-Path $applicationRoot $name))){throw 'Two environment authorities were found; use one private environment directory.'}
    }
    $start=[Diagnostics.ProcessStartInfo]::new($nodeBinary)
    $start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
    $start.WorkingDirectory=$applicationRoot
    foreach($entry in @('-e','const e=require(process.argv[1]);e.loadEnvConfig(process.argv[2],false,{info(){},error(){}},true);process.stdout.write(JSON.stringify(process.env));',(Join-Path $applicationRoot 'node_modules/@next/env'),[string]$configuration.environmentDirectory)){$start.ArgumentList.Add($entry)}
    $keep='^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|SYSTEMDRIVE|OS|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$'
    foreach($key in @($start.Environment.Keys)){if($key -notmatch $keep){$start.Environment.Remove($key)|Out-Null}}
    $process=[Diagnostics.Process]::Start($start)
    try{
        $outputTask=$process.StandardOutput.ReadToEndAsync();$errorTask=$process.StandardError.ReadToEndAsync()
        if(-not $process.WaitForExit(15000)){$process.Kill();throw 'Environment loading timed out.'}
        if($process.ExitCode -ne 0){throw 'Private environment could not be loaded; check its format and permissions.'}
        $values=$outputTask.GetAwaiter().GetResult() | ConvertFrom-Json -AsHashtable
        $null=$errorTask.GetAwaiter().GetResult()
        $result=@{}
        foreach($key in [Environment]::GetEnvironmentVariables('Process').Keys){$result[[string]$key]=$null}
        foreach($key in $values.Keys){$result[[string]$key]=[string]$values[$key]}
        $result.NODE_ENV='production';$result.NEXT_TELEMETRY_DISABLED='1';$result.NEXT_DIST_DIR=$buildDirectory
        $result.TEMP=Join-Path $stateDirectory 'temp';$result.TMP=$result.TEMP
        return $result
    }finally{$process.Dispose()}
}
function Start-Node([string]$Role,[string[]]$Arguments,[hashtable]$Environment){
    $options=@{FilePath=$nodeBinary;ArgumentList=($Arguments|ForEach-Object {Quote-Argument $_});WorkingDirectory=$applicationRoot;WindowStyle='Hidden';PassThru=$true;Environment=$Environment;RedirectStandardOutput=(Join-Path $stateDirectory ($Role+'.stdout.log'));RedirectStandardError=(Join-Path $stateDirectory ($Role+'.stderr.log'))}
    return Start-Process @options
}
function Stop-Owned($Value){
    $failures=[Collections.Generic.List[string]]::new()
    foreach($role in @('scheduler','backend')){
        $record=@($Value.processes|Where-Object {$_.role -eq $role})
        if($record.Count -eq 0){continue}
        try{$process=Exact-Process $record[0];if($process){Stop-Process -Id $process.Id -ErrorAction Stop;$process.WaitForExit(10000)|Out-Null;if(-not $process.HasExited){throw 'Application process did not stop.'}}}catch{$failures.Add($role+': '+$_.Exception.Message)}
    }
    $databaseRecord=@($Value.processes|Where-Object {$_.role -eq 'postgres'})
    if($databaseRecord.Count){
        try{
            if(Exact-Process $databaseRecord[0]){
                & (Join-Path $configuration.postgres.binDirectory 'pg_ctl.exe') -D $configuration.postgres.dataDirectory -m fast -w -t 30 stop
                if($LASTEXITCODE -ne 0){throw 'PostgreSQL clean stop failed.'}
            }
            $control=& (Join-Path $configuration.postgres.binDirectory 'pg_controldata.exe') $configuration.postgres.dataDirectory
            if($LASTEXITCODE -ne 0 -or ($control -join "`n") -notmatch 'Database cluster state:\s+shut down'){throw 'PostgreSQL clean state not verified.'}
        }catch{$failures.Add('postgres: '+$_.Exception.Message)}
    }
    if($failures.Count){throw ($failures -join ' ')}
}
if($Action -eq 'Status'){
    if(-not(Test-Path -LiteralPath $recordPath)){[pscustomobject]@{state='not_started';origin="http://127.0.0.1:$port"};return}
    Private-Path $stateDirectory
    $state=Get-Content -Raw -LiteralPath $recordPath|ConvertFrom-Json
    if($state.ownerSid -cne $ownerSid -or $state.configurationSha256 -cne $configurationHash){throw 'Runtime owner/configuration differs from its startup record.'}
    $roles=@(foreach($record in $state.processes){[pscustomobject]@{role=$record.role;running=($null -ne (Exact-Process $record))}})
    $running=@($roles|Where-Object running)
    $complete=$running.Count -eq 3 -and @('postgres','backend','scheduler'|Where-Object {$_ -notin $running.role}).Count -eq 0
    $ready=$false
    if($complete){
        # Trust readiness only from the loopback listener owned by this recorded Backend.
        $owner=($state.processes|Where-Object role -eq backend).processId
        $listener=@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
        if($listener.Count -eq 1 -and $listener[0].LocalAddress -eq '127.0.0.1' -and $listener[0].OwningProcess -eq $owner){
            try{$ready=(Invoke-WebRequest ("http://127.0.0.1:$port/api/health/ready") -NoProxy -MaximumRedirection 0 -TimeoutSec 5 -SkipHttpErrorCheck).StatusCode -eq 200}
            catch [System.Net.Http.HttpRequestException]{}catch [System.OperationCanceledException]{}
        }
    }
    $actual=if($ready){'running'}elseif($running.Count){'degraded'}elseif($state.state -in @('running','starting')){'interrupted'}else{$state.state}
    [pscustomobject]@{state=$actual;recordedState=$state.state;ready=$ready;origin="http://127.0.0.1:$port";processes=$roles;buildId=$state.buildId};return
}
if($Action -eq 'Start'){
    if([IO.DriveInfo]::new('C:\').AvailableFreeSpace -lt 5GB){throw 'C: requires the established 5 GiB free-space floor.'}
    foreach($path in @($applicationRoot,$nodeBinary,(Join-Path $applicationRoot ($buildDirectory+'/BUILD_ID')))){if(-not(Test-Path -LiteralPath $path)){throw 'Application build or Node prerequisite is missing.'}}
    if(-not(Test-Path -LiteralPath $stateDirectory)){
        $null=New-Item -ItemType Directory -Path $stateDirectory
        $security=Get-Acl -LiteralPath $stateDirectory;$security.SetAccessRuleProtection($true,$false)
        foreach($principal in @($ownerSid,'S-1-5-18','S-1-5-32-544')){$security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($principal),'FullControl','ContainerInherit,ObjectInherit','None','Allow'))}
        Set-Acl -LiteralPath $stateDirectory -AclObject $security
    }
}
Private-Path $stateDirectory
$lock=[IO.File]::Open((Join-Path $stateDirectory 'lifecycle.lock'),'OpenOrCreate','ReadWrite','None')
try{
    if($Action -eq 'Stop'){
        if(-not(Test-Path -LiteralPath $recordPath)){throw 'No owned runtime record exists; nothing was stopped.'}
        $state=Get-Content -Raw -LiteralPath $recordPath|ConvertFrom-Json
        if($state.ownerSid -cne $ownerSid -or $state.configurationSha256 -cne $configurationHash){throw 'Restore the original startup configuration before stopping this instance.'}
        Stop-Owned $state;$state.state='stopped';Save-State $state
        Write-Output 'Owned application processes stopped; PostgreSQL clean shutdown verified. Endpoint identities and data are preserved.';return
    }
    if(Test-Path -LiteralPath $recordPath){
        $previous=Get-Content -Raw -LiteralPath $recordPath|ConvertFrom-Json
        if($previous.ownerSid -cne $ownerSid){throw 'Runtime owner mismatch.'}
        if(@($previous.processes|Where-Object {$null -ne (Exact-Process $_)}).Count){throw 'This installation already has running processes; use Status or Stop.'}
    }
    if([Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Run native PostgreSQL and this development launcher as a standard Windows user.'}
    if(@(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue).Count){throw 'Application port is occupied; no existing process was changed.'}
    $null=New-Item -ItemType Directory -Path (Join-Path $stateDirectory 'temp') -Force
    $environment=Load-Environment
    $expectedOrigin="http://127.0.0.1:$port"
    if($environment.APP_ORIGIN -cne $expectedOrigin -or $environment.INSIDEER_ENVIRONMENT -notin @('development','qualification')){throw 'This launcher requires an explicit Development/Evaluation loopback configuration; Production deployment is separate.'}
    $environment.PLATFORM_INSTANCE_ID='native-'+[guid]::NewGuid().ToString('N')
    foreach($check in @(@('scripts/check-runtime.mjs'),@('scripts/check-production-config.mjs','--production'))){
        $checkProcess=Start-Node 'configuration-check' $check $environment
        if(-not $checkProcess.WaitForExit(30000) -or $checkProcess.ExitCode -ne 0){if(-not $checkProcess.HasExited){$checkProcess.Kill()};throw 'Canonical application configuration check failed; see private configuration-check logs.'}
    }
    $pg=$configuration.postgres
    if([int]$pg.port -lt 1024 -or [int]$pg.port -gt 65535 -or [string]$pg.expectedSystemIdentifier -notmatch '^[0-9]{10,20}$'){throw 'PostgreSQL port/system identity must be explicit.'}
    $control=& (Join-Path $pg.binDirectory 'pg_controldata.exe') $pg.dataDirectory
    if($LASTEXITCODE -ne 0 -or ($control -join "`n") -notmatch ('(?m)^Database system identifier:[ \t]+'+[regex]::Escape([string]$pg.expectedSystemIdentifier)+'[ \t]*$')){throw 'Configured PostgreSQL does not match its expected identity.'}
    $stateLines=@($control|Where-Object { $_ -like 'Database cluster state:*' })
    if($stateLines.Count -ne 1){throw 'PostgreSQL control state could not be parsed.'}
    $databaseState=([string]$stateLines[0]).Split(':',2)[1].Trim()
    $cleanDatabase=$databaseState -ceq 'shut down'
    if(-not $cleanDatabase){
        if(-not $RecoverDatabase -or -not(Test-Path -LiteralPath $recordPath)){throw 'Database needs ordinary crash recovery; review the previous owned runtime and use Start -RecoverDatabase.'}
        if($previous.configurationSha256 -cne $configurationHash -or @($previous.processes|Where-Object role -eq 'postgres').Count -ne 1){throw 'Crash recovery requires this installation''s unchanged configuration and previous PostgreSQL ownership record.'}
        if($databaseState -cne 'in production'){throw 'Unexpected database recovery state; manual diagnosis required.'}
        if(@(Get-NetTCPConnection -State Listen -LocalPort ([int]$pg.port) -ErrorAction SilentlyContinue).Count){throw 'Database listener is occupied; crash recovery refused.'}
    }
    if($ValidateOnly){Write-Output 'Native product configuration and prerequisites verified; no services started.';return}
    $state=@{ownerSid=$ownerSid;configurationSha256=$configurationHash;state='starting';origin=$expectedOrigin;startedAt=[datetime]::UtcNow.ToString('o');processes=@();buildId=[IO.File]::ReadAllText((Join-Path $applicationRoot ($buildDirectory+'/BUILD_ID'))).Trim()}
    $postgresAttempted=$false;$activationFileTime=[datetime]::UtcNow.ToFileTimeUtc()
    try{
        $pg=$configuration.postgres
        if(Test-Path -LiteralPath (Join-Path $pg.dataDirectory 'postmaster.pid')){
            $stale=[IO.File]::ReadAllLines((Join-Path $pg.dataDirectory 'postmaster.pid'))
            $priorPg=@($previous.processes|Where-Object role -eq 'postgres')
            if(-not $RecoverDatabase -or $stale.Count -lt 2 -or $priorPg.Count -ne 1 -or [int]$stale[0] -ne [int]$priorPg[0].processId -or [IO.Path]::GetFullPath($stale[1]) -ine [string]$pg.dataDirectory -or (Get-Process -Id ([int]$stale[0]) -ErrorAction SilentlyContinue)){throw 'Existing postmaster PID file is not bound to this stopped installation.'}
            # pg_ctl/PostgreSQL handles its own stale PID and normal WAL recovery; never delete or repair data here.
        }
        if(@(Get-NetTCPConnection -State Listen -LocalPort ([int]$pg.port) -ErrorAction SilentlyContinue).Count){throw 'Configured PostgreSQL port is occupied; no existing process was changed.'}
        $postgresAttempted=$true
        & (Join-Path $pg.binDirectory 'pg_ctl.exe') -D $pg.dataDirectory -l (Join-Path $stateDirectory 'postgres.log') -o ('-c config_file="'+$pg.configurationFile+'" -c listen_addresses=127.0.0.1 -c port='+[string]$pg.port) -w -t 60 start
        if($LASTEXITCODE -ne 0){throw 'PostgreSQL startup failed.'}
        $postmasterId=[int]([IO.File]::ReadAllLines((Join-Path $pg.dataDirectory 'postmaster.pid'))[0])
        $postmaster=Get-Process -Id $postmasterId
        if($postmaster.Path -ine (Join-Path $pg.binDirectory 'postgres.exe')){throw 'Unexpected PostgreSQL executable.'}
        $state.processes+=Process-Record 'postgres' $postmaster;Save-State $state
        $backend=Start-Node 'backend' @((Join-Path $applicationRoot 'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p',[string]$port) $environment
        $state.processes+=Process-Record 'backend' $backend;Save-State $state
        # Liveness precedes scheduler startup; readiness requires the scheduler heartbeat.
        $liveDeadline=[datetime]::UtcNow.AddSeconds(90);$live=$false
        while([datetime]::UtcNow -lt $liveDeadline){
            if($backend.HasExited){throw 'Backend exited before liveness.'}
            try{$response=Invoke-WebRequest ($expectedOrigin+'/api/health/live') -TimeoutSec 3 -SkipHttpErrorCheck;if($response.StatusCode -eq 200){$live=$true;break}}catch [System.Net.Http.HttpRequestException]{}catch [System.OperationCanceledException]{}
            Start-Sleep -Milliseconds 500
        }
        if(-not $live){throw 'Backend liveness deadline exceeded.'}
        $environment.HUNT_SCHEDULER_URL=$expectedOrigin+'/api/internal/hunts/scheduled/run'
        $environment.INTEGRATION_SCHEDULER_URL=$expectedOrigin+'/api/internal/integrations/scheduled/run'
        $environment.TELEMETRY_RECOVERY_SCHEDULER_URL=$expectedOrigin+'/api/internal/telemetry/recovery/run'
        $environment.PLATFORM_SCHEDULER_HEARTBEAT_URL=$expectedOrigin+'/api/internal/platform/runtime-heartbeat'
        $environment.BEHAVIOR_SCHEDULER_URL=$expectedOrigin+'/api/internal/behavior-intelligence/run'
        $schedulerEnvironment=@{}
        $schedulerKeys=@('PLATFORM_SCHEDULER_TOKEN','PLATFORM_INSTANCE_ID','NEXT_PUBLIC_APP_VERSION','HUNT_SCHEDULER_URL','INTEGRATION_SCHEDULER_URL','TELEMETRY_RECOVERY_SCHEDULER_URL','PLATFORM_SCHEDULER_HEARTBEAT_URL','BEHAVIOR_SCHEDULER_URL','BEHAVIOR_INFERENCE_ENABLED','BEHAVIOR_AUTO_PREPARE_ENABLED','TEMP','TMP','NODE_ENV')
        foreach($key in $environment.Keys){
            $schedulerEnvironment[$key]=if($key -match '^(PATH|PATHEXT|SYSTEMROOT|WINDIR|COMSPEC|USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|SYSTEMDRIVE|OS|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$' -or $key -in $schedulerKeys){$environment[$key]}else{$null}
        }
        $schedulerEnvironment.PLATFORM_INSTANCE_ID=$environment.PLATFORM_INSTANCE_ID+'-scheduler'
        $scheduler=Start-Node 'scheduler' @((Join-Path $applicationRoot 'runtime/scheduled-hunt-runner.mjs')) $schedulerEnvironment
        $state.processes+=Process-Record 'scheduler' $scheduler;Save-State $state
        $deadline=[datetime]::UtcNow.AddSeconds(90);$ready=$false
        while([datetime]::UtcNow -lt $deadline){
            if($backend.HasExited -or $scheduler.HasExited){throw 'Backend or scheduler exited during startup; see the component logs.'}
            try{$response=Invoke-WebRequest ($expectedOrigin+'/api/health/ready') -TimeoutSec 3 -SkipHttpErrorCheck;if($response.StatusCode -eq 200){$ready=$true;break}}catch [System.Net.Http.HttpRequestException]{}catch [System.OperationCanceledException]{}
            Start-Sleep -Milliseconds 500
        }
        if(-not $ready){throw 'Backend readiness deadline exceeded.'}
        $state.state='running';Save-State $state
        Write-Output ("Product running at $expectedOrigin. Use the existing authenticated sign-in. Status/Stop use this same configuration.")
    }catch{
        $original=$_.Exception.Message
        # A startup timeout can leave PostgreSQL running: adopt only this attempt's exact new process.
        if($postgresAttempted -and -not @($state.processes|Where-Object {$_.role -eq 'postgres'}).Count -and (Test-Path -LiteralPath (Join-Path $configuration.postgres.dataDirectory 'postmaster.pid'))){
            $processId=[int]([IO.File]::ReadAllLines((Join-Path $configuration.postgres.dataDirectory 'postmaster.pid'))[0])
            $candidate=Get-Process -Id $processId -ErrorAction Stop
            if($candidate.Path -ine (Join-Path $configuration.postgres.binDirectory 'postgres.exe') -or $candidate.StartTime.ToUniversalTime().ToFileTimeUtc() -lt $activationFileTime){throw ($original+' PostgreSQL startup ownership could not be verified; no unrelated process was stopped.')}
            $state.processes+=Process-Record 'postgres' $candidate
        }
        Save-State $state
        try{Stop-Owned $state;$state.state='stopped_after_failure';Save-State $state}catch{throw ($original+' Cleanup also failed: '+$_.Exception.Message)}
        throw $original
    }
}finally{$lock.Dispose()}
