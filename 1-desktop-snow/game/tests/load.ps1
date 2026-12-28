# What is the PC busy with right now? (names and percentages only)
$n = [Environment]::ProcessorCount
$a = @{}; Get-Process | ForEach-Object { try { $a[$_.Id] = $_.TotalProcessorTime.TotalMilliseconds } catch {} }
$t = [Diagnostics.Stopwatch]::StartNew(); Start-Sleep -Milliseconds 3000
$r = Get-Process | ForEach-Object { try { if ($a.ContainsKey($_.Id)) { [pscustomobject]@{ Name = $_.ProcessName; Cpu = ($_.TotalProcessorTime.TotalMilliseconds - $a[$_.Id]) / $t.ElapsedMilliseconds * 100 } } } catch {} }
'CPU, percent of one core ({0} logical cores), total {1:N0}' -f $n, ($r | Measure-Object Cpu -Sum).Sum
$r | Group-Object Name | ForEach-Object { [pscustomobject]@{ Name = $_.Name; Cpu = ($_.Group | Measure-Object Cpu -Sum).Sum } } | Sort-Object Cpu -Descending | Select-Object -First 9 | ForEach-Object { '  {0,-28} {1,6:N1}' -f $_.Name, $_.Cpu }
$g = (Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage' -SampleInterval 2 -MaxSamples 1).CounterSamples
'GPU 3D total {0:N1} %' -f ($g | Measure-Object CookedValue -Sum).Sum
$g | Where-Object CookedValue -gt 0.5 | ForEach-Object { $id = [int]([regex]::Match($_.InstanceName, 'pid_(\d+)').Groups[1].Value); [pscustomobject]@{ N = (Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName; V = $_.CookedValue } } | Sort-Object V -Descending | Select-Object -First 6 | ForEach-Object { '  {0,-28} {1,6:N1}' -f $_.N, $_.V }
