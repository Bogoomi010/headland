# 시험용 Hyper-V VM(bonsai-test) 다루기. 사용법은 RULES/test-rules.md.
#   vm.ps1 up                  검사점 clean 으로 되돌려 켜고 바탕 화면이 뜰 때까지 기다림 (-Keep: 되돌리지 않고 켜기만)
#   vm.ps1 down                끔
#   vm.ps1 ip                  게스트 IP
#   vm.ps1 push <파일> [<게스트 경로>]   파일을 게스트로 복사 (기본 C:\ga\)
#   vm.ps1 run '<명령>'        로그인된 바탕 화면에서 실행하고 출력을 돌려줌 (-NoWait: 띄워 두고 바로 돌아옴)
#   vm.ps1 ps '<스크립트>'     화면 없이 관리자 PowerShell 로 실행
#   vm.ps1 shot <png>          게스트 화면을 찍음 (호스트 화면은 건드리지 않음)
#   vm.ps1 key <가상 키 코드>  게스트에 키를 누름
param([Parameter(Mandatory)][string]$Cmd, [string]$A, [string]$B, [switch]$NoWait, [switch]$Keep, [int]$Timeout = 120)
$ErrorActionPreference = 'Stop'
$Name = 'bonsai-test'
$Dir = 'D:\VM\bonsai-test'

function Get-Cred { New-Object pscredential('tester', (ConvertTo-SecureString (Get-Content "$Dir\guest-password.txt" -Raw).Trim() -AsPlainText -Force)) }
function Get-Sess { New-PSSession -VMName $Name -Credential (Get-Cred) }
function Get-Wmi { Get-CimInstance -Namespace root\virtualization\v2 -ClassName Msvm_ComputerSystem -Filter "ElementName='$Name'" }
# 게스트에게 직접 물음: 호스트가 아는 주소(Get-VMNetworkAdapter)는 켠 직후 한동안 비어 있음
function Get-Ip {
    $s = Get-Sess
    # 호스트의 Default Switch 와 같은 대역의 주소를 먼저 (Join-HostNet 이 넣은 주소)
    $near = (Get-HostNet) -replace '\d+$', ''
    Invoke-Command -Session $s -ArgumentList $near { param($near) (Get-NetIPAddress -AddressFamily IPv4 | Where-Object IPAddress -notlike '127.*' | Where-Object IPAddress -notlike '169.254.*' | Sort-Object { -not $_.IPAddress.StartsWith($near) } | Select-Object -First 1).IPAddress }
    Remove-PSSession $s
}

# 호스트 쪽 Default Switch 의 주소
function Get-HostNet { (Get-NetIPAddress -InterfaceAlias 'vEthernet (Default Switch)' -AddressFamily IPv4).IPAddress }
# 게스트를 호스트와 같은 대역에 둠. 검사점은 켜진 채 찍은 것이라 게스트가 그때의 주소를 들고 있는데, 호스트를 다시 켜면 Default Switch 의 대역이 바뀌어
# 그 주소로는 호스트에서 닿지 않고(CDP 연결 실패), 게이트웨이와 DNS 도 없는 곳을 가리켜 게스트의 프로세스들이 응답을 기다리느라 수십 초씩 멈춤.
# 주소를 다시 받게 해도(ipconfig /renew) 응답이 없으므로, 호스트 대역의 주소와 호스트를 게이트웨이, DNS 로 직접 넣음 (Default Switch 는 늘 /20)
function Join-HostNet {
    $h = Get-HostNet
    $p = $h -split '\.'
    $mine = ($p[0..2] -join '.') + '.' + (([int]$p[3] + 77) % 250 + 2)
    $s = Get-Sess
    Invoke-Command -Session $s -ArgumentList $h, $mine {
        param($h, $mine)
        $near = $h -replace '\d+$', ''
        if (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress.StartsWith($near) }) { return }
        $if = (Get-NetAdapter | Where-Object Status -eq 'Up' | Select-Object -First 1).Name
        netsh interface ipv4 set address "$if" static $mine 255.255.240.0 $h | Out-Null
        netsh interface ipv4 set dnsservers "$if" static $h primary validate=no | Out-Null
    }
    Remove-PSSession $s
}

# 게스트가 켜져서 tester 의 바탕 화면(explorer)이 뜨고 네트워크가 잡힐 때까지
function Wait-Desktop {
    $end = (Get-Date).AddMinutes(5)
    while ((Get-Date) -lt $end) {
        try {
            $s = Get-Sess
            $ok = Invoke-Command -Session $s { [bool](Get-Process explorer -IncludeUserName -ErrorAction SilentlyContinue | Where-Object UserName -like '*\tester') }
            Remove-PSSession $s
            if ($ok -and (Get-Ip)) { return }
        } catch {}
        Start-Sleep 3
    }
    throw 'guest desktop did not come up'
}

switch ($Cmd) {
    'up' {
        if (-not $Keep) { Restore-VMSnapshot -VMName $Name -Name clean -Confirm:$false }
        if ((Get-VM $Name).State -ne 'Running') { Start-VM $Name }
        Wait-Desktop
        # 켜고 10여 분 뒤 Windows Update 가 설치를 시작하면 디스크가 밀려 프로세스 하나 띄우는 데 몇 분씩 걸림 (앱이 멈춘 것처럼 보임)
        # 이번에 켠 동안만 업데이트 서비스를 멈추고 시험 폴더와 git 을 Defender 검사에서 뺌. 검사점은 그대로라 다음 up 때 다시 함
        $s = Get-Sess
        Invoke-Command -Session $s {
            foreach ($n in 'wuauserv', 'UsoSvc', 'BITS', 'DoSvc') { sc.exe config $n start= disabled | Out-Null; Stop-Service $n -Force -NoWait -ErrorAction SilentlyContinue }
            Add-MpPreference -ExclusionPath 'C:\ga', 'C:\Program Files\Git' -ErrorAction SilentlyContinue
        }
        Remove-PSSession $s
        Join-HostNet
        Get-Ip
    }
    'down' { Stop-VM $Name -TurnOff -Force }
    'ip' { Get-Ip }
    'push' {
        $s = Get-Sess
        Copy-Item -ToSession $s -Path $A -Destination $(if ($B) { $B } else { 'C:\ga\' }) -Force
        Remove-PSSession $s
    }
    'ps' {
        $s = Get-Sess
        Invoke-Command -Session $s -ScriptBlock ([scriptblock]::Create($A))
        Remove-PSSession $s
    }
    'run' {
        # PowerShell Direct 는 화면 없는 세션이라 창을 띄우거나 마우스를 움직이지 못함: 예약 작업으로 로그인된 세션에서 돌림
        $s = Get-Sess
        Invoke-Command -Session $s -ArgumentList $A, $NoWait.IsPresent, $Timeout {
            param($line, $nowait, $timeout)
            Remove-Item C:\ga\run.out, C:\ga\run.code -ErrorAction SilentlyContinue
            Set-Content C:\ga\run.cmd -Encoding oem -Value "@echo off`r`nchcp 65001 > nul`r`ncd /d C:\ga`r`n$line"
            # conhost --headless: 콘솔 창 없이 돌림 (콘솔 창이 뜨면 시험하는 창을 가리고 포커스를 가져감)
            $arg = if ($nowait) { '--headless cmd /c C:\ga\run.cmd' } else { '--headless cmd /c C:\ga\run.cmd > C:\ga\run.out 2>&1 & call echo %^errorlevel% > C:\ga\run.code' }
            $task = New-ScheduledTaskAction -Execute conhost.exe -Argument $arg
            # 띄워 두는 것(ga-app)은 작업이 계속 돌고 있으므로, 기다리는 명령(ga-run)과 이름을 달리함 (도는 작업을 다시 등록하면 멈춤).
            # 먼저 띄운 앱은 꺼지지 않으니, 다시 띄우기 전에 앱을 닫을 것
            $name = if ($nowait) { 'ga-app' } else { 'ga-run' }
            Stop-ScheduledTask $name -ErrorAction SilentlyContinue
            Register-ScheduledTask $name -Action $task -Principal (New-ScheduledTaskPrincipal -UserId tester -LogonType Interactive) -Force | Out-Null
            Start-ScheduledTask $name
            if ($nowait) { return }
            $end = (Get-Date).AddSeconds($timeout)
            while (-not (Test-Path C:\ga\run.code)) { if ((Get-Date) -gt $end) { throw "시간 초과: $line" }; Start-Sleep -Milliseconds 300 }
            Get-Content C:\ga\run.out -Encoding utf8
        }
        Remove-PSSession $s
    }
    'shot' {
        # 화면 축소본을 Hyper-V 에서 직접 받음 (RGB565): 게스트에 도구가 필요 없고 호스트 화면도 건드리지 않음
        Add-Type -AssemblyName System.Drawing
        $vm = Get-Wmi
        $set = Get-CimAssociatedInstance -InputObject $vm -ResultClassName Msvm_VirtualSystemSettingData | Where-Object VirtualSystemType -eq 'Microsoft:Hyper-V:System:Realized'
        $svc = Get-CimInstance -Namespace root\virtualization\v2 -ClassName Msvm_VirtualSystemManagementService
        $v = Get-VMVideo -VMName $Name
        $w = [uint16]$v.HorizontalResolution; $h = [uint16]$v.VerticalResolution
        $r = Invoke-CimMethod -InputObject $svc -MethodName GetVirtualSystemThumbnailImage -Arguments @{ TargetSystem = $set; WidthPixels = $w; HeightPixels = $h }
        $bmp = New-Object System.Drawing.Bitmap([int]$w, [int]$h, [System.Drawing.Imaging.PixelFormat]::Format16bppRgb565)
        $bits = $bmp.LockBits((New-Object System.Drawing.Rectangle(0, 0, $w, $h)), 'WriteOnly', $bmp.PixelFormat)
        [Runtime.InteropServices.Marshal]::Copy([byte[]]$r.ImageData, 0, $bits.Scan0, $r.ImageData.Length)
        $bmp.UnlockBits($bits)
        $bmp.Save($A, [System.Drawing.Imaging.ImageFormat]::Png)
        $A
    }
    'key' {
        $kb = Get-CimAssociatedInstance -InputObject (Get-Wmi) -ResultClassName Msvm_Keyboard
        Invoke-CimMethod -InputObject $kb -MethodName TypeKey -Arguments @{ keyCode = [uint32]$A } | Out-Null
    }
    default { throw "모르는 명령: $Cmd" }
}
