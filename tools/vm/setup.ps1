# 시험용 Hyper-V VM(bonsai-test)을 처음부터 만듦: VM 생성, Windows 11 평가판 무인 설치, 시험 도구 설치, 검사점 clean.
# 평가판은 90일 뒤 만료되므로 그때 VM 을 지우고 다시 돌림. 관리자 권한은 필요 없고 Hyper-V 관리자 그룹이면 됨.
# 미리 D:\VM\bonsai-test 에 둘 것:
#   win11-eval-25h2-ko.iso   https://aka.ms/Win11E-ISO-25H2-ko-kr
#   guest\git-setup.exe      Git for Windows 64-bit 설치 파일
#   guest\python-embed.zip   python.org 의 embeddable package (amd64)
# pycdlib 가 필요함 (python -m pip install pycdlib).
$ErrorActionPreference = 'Stop'
$Name = 'bonsai-test'
$Dir = 'D:\VM\bonsai-test'
$Here = $PSScriptRoot
$vm = "$Here\vm.ps1"

if (Get-VM $Name -ErrorAction SilentlyContinue) { throw "VM $Name already exists. Remove it first (Remove-VM, then delete $Dir\$Name.vhdx)." }

# 게스트 계정 tester 의 암호: 레포 밖에 둠
$pw = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 18 | ForEach-Object { [char]$_ })
Set-Content "$Dir\guest-password.txt" -Value $pw -Encoding ascii -NoNewline
python "$Here\mkiso.py" "$Here\autounattend.xml" "$Dir\guest-password.txt" "$Dir\unattend.iso"
if ($LASTEXITCODE) { throw 'mkiso failed' }

New-VHD -Path "$Dir\$Name.vhdx" -SizeBytes 64GB -Dynamic | Out-Null
New-VM -Name $Name -Generation 2 -MemoryStartupBytes 8GB -VHDPath "$Dir\$Name.vhdx" -SwitchName 'Default Switch' -Path $Dir | Out-Null
Set-VM -Name $Name -ProcessorCount 6 -StaticMemory -AutomaticCheckpointsEnabled $false -CheckpointType Standard -AutomaticStartAction Nothing -AutomaticStopAction ShutDown
Set-VMVideo -VMName $Name -HorizontalResolution 1920 -VerticalResolution 1080 -ResolutionType Single
Set-VMKeyProtector -VMName $Name -NewLocalKeyProtector
Enable-VMTPM -VMName $Name
$dvd = Add-VMDvdDrive -VMName $Name -Path "$Dir\win11-eval-25h2-ko.iso" -Passthru
Add-VMDvdDrive -VMName $Name -Path "$Dir\unattend.iso"
Set-VMFirmware -VMName $Name -FirstBootDevice $dvd

# 설치 CD 는 "아무 키나 누르면 CD 로 부팅" 을 몇 초만 기다림: 켜자마자 키를 계속 눌러 줌
Start-VM $Name
1..20 | ForEach-Object { & $vm key 13; Start-Sleep -Milliseconds 500 }

# 설치가 끝나 tester 계정으로 접속될 때까지 (15분쯤)
$end = (Get-Date).AddMinutes(60)
while ($true) {
    try { if (& $vm ps '$true') { break } } catch {}
    if ((Get-Date) -gt $end) { throw 'Windows install did not finish in 60 minutes' }
    Start-Sleep 20
}
# 처음 접속된 뒤에도 설치 마무리로 한 번 더 재시작함: 넉넉히 기다린 뒤 바탕 화면이 뜬 것을 다시 확인
Start-Sleep 300
& $vm up -Keep
& $vm key 27 # 첫 로그인 때 열려 있는 시작 메뉴를 닫음

# 설치 매체를 빼고 게스트를 시험용으로 다듬음
Get-VMDvdDrive -VMName $Name | Remove-VMDvdDrive
& $vm ps @'
New-Item -ItemType Directory -Force C:\ga | Out-Null
$wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
Remove-ItemProperty $wl -Name AutoLogonCount -ErrorAction SilentlyContinue   # 자동 로그인 횟수 제한을 없앰
Set-LocalUser tester -PasswordNeverExpires $true
powercfg /change monitor-timeout-ac 0; powercfg /change standby-timeout-ac 0
# 관리자 승인 창 없이 올림, 잠금 화면 없음
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name ConsentPromptBehaviorAdmin -Value 0
New-Item 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization' -Force | Out-Null
Set-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization' -Name NoLockScreen -Value 1
# 시험 도중 업데이트가 끼어들지 않게 자동 업데이트를 끔
New-Item 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' -Force | Out-Null
Set-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU' -Name NoAutoUpdate -Value 1
# WebView2 의 원격 디버깅(127.0.0.1:9222)을 호스트에서 붙을 수 있게 9223 으로 내보냄
netsh interface portproxy add v4tov4 listenport=9223 listenaddress=0.0.0.0 connectport=9222 connectaddress=127.0.0.1 | Out-Null
netsh advfirewall firewall add rule name=ga-cdp dir=in action=allow protocol=TCP localport=9223 | Out-Null
'@
& $vm push "$Dir\guest\git-setup.exe"
& $vm push "$Dir\guest\python-embed.zip"
& $vm push "$Here\win.py"
& $vm ps @'
Expand-Archive C:\ga\python-embed.zip C:\ga\python -Force
Start-Process C:\ga\git-setup.exe -ArgumentList '/VERYSILENT','/NORESTART','/NOCANCEL','/SP-' -Wait
Remove-Item C:\ga\git-setup.exe, C:\ga\python-embed.zip
& 'C:\Program Files\Git\cmd\git.exe' --version
'@

# 깨끗한 상태를 검사점으로: 시험마다 여기로 되돌림 (켜진 채로 찍어 되돌리면 바로 바탕 화면)
Restart-VM $Name -Force
Start-Sleep 240 # 다시 켜져 자동 로그인되고 바탕 화면이 가라앉을 때까지
& $vm up -Keep
& $vm ps 'Unregister-ScheduledTask ga-run -Confirm:$false -ErrorAction SilentlyContinue; Remove-Item C:\ga\run.* -Force -ErrorAction SilentlyContinue'
Checkpoint-VM -Name $Name -SnapshotName clean
Stop-VM $Name -TurnOff -Force
'done: checkpoint clean'
