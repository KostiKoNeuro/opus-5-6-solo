param([int]$Level = 3)
# CPU, GPU and memory of the running program over ten seconds
Add-Type -Name C -Namespace K -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool QueryProcessCycleTime(IntPtr h, out ulong c);'
$mhz = (Get-ItemProperty 'HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0').'~MHz'
function Gpu($id) { (Get-Counter "\GPU Engine(pid_$($id)_*)\Utilization Percentage" -SampleInterval 2 -MaxSamples 4).CounterSamples | Group-Object Path | ForEach-Object { ($_.Group | Measure-Object CookedValue -Average).Average } | Measure-Object -Sum }
$dwmId = (Get-Process dwm | Select-Object -First 1).Id
$exe = Join-Path (Split-Path $PSScriptRoot) 'Snowdrift.exe'
$d0 = Gpu $dwmId
$p = Start-Process $exe -ArgumentList "--level $Level --hurry 10" -PassThru
Start-Sleep 6
$h = $p.Handle; [uint64]$a = 0; [uint64]$b = 0
[K.C]::QueryProcessCycleTime($h, [ref]$a) | Out-Null; $t0 = Get-Date
$g = Gpu $p.Id
[K.C]::QueryProcessCycleTime($h, [ref]$b) | Out-Null; $sec = ((Get-Date) - $t0).TotalSeconds
$d1 = Gpu $dwmId; $p.Refresh()
"level {0}: CPU {1:N1}% of one core ({2:N2}% of the PC), GPU {3:N1}% + compositor {4:N1}% (was {5:N1}% without snow), memory {6:N0} MB" -f $Level, (100*($b-$a)/1e6/$mhz/$sec), (100*($b-$a)/1e6/$mhz/$sec/[Environment]::ProcessorCount), $g.Sum, $d1.Sum, $d0.Sum, ($p.PrivateMemorySize64/1MB)
Start-Process $exe -ArgumentList '--quit' -Wait; $p.WaitForExit(4000) | Out-Null
