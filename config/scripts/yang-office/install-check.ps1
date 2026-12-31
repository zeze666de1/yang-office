# This script changes a disposable Windows guest. -Preflight only validates inputs.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$Sha256,
    [string]$PreviousInstaller,
    [string]$PreviousSha256,
    [switch]$Preflight
)
$ErrorActionPreference = 'Stop'
$guid = '121f45ad-9c6a-55c9-a32e-64a4cb673b7b'
$installKey = "HKCU:\Software\$guid"
$removeKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$guid"
$classes = 'HKCU:\Software\Classes'
$scheme = "$classes\yang-office"
$otherScheme = "$classes\orca"
$product = 'Yang Office'
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'Yang Office.lnk'

function Test-YangUpgrade([string]$From, [string]$To) {
    # Get-YangSetup validates both names. Windows PowerShell 5.1 lacks [semver].
    $old = $From -csplit '-rc\.'
    $new = $To -csplit '-rc\.'
    $order = ([version]$old[0]).CompareTo([version]$new[0])
    if ($order -ne 0) { return $order -lt 0 }
    if ($old.Length -eq 1) { return $false }
    if ($new.Length -eq 1) { return $true }
    # Positive decimal identifiers have no leading zeroes. Avoid integer overflow.
    if ($old[1].Length -ne $new[1].Length) { return $old[1].Length -lt $new[1].Length }
    return [string]::CompareOrdinal($old[1], $new[1]) -lt 0
}

function Test-YangVersionInfo($Info, [string]$Version, [switch]$Setup) {
    $core = ($Version -csplit '-rc\.')[0]
    if ($core -ceq $Version) { return $Info.ProductVersion -in @($Version, "$Version.0") }
    $numeric = "$core.0"
    $productVersion = if ($Setup) { $Version } else { $numeric }
    $fixedFile = $Info.FileMajorPart, $Info.FileMinorPart, $Info.FileBuildPart, $Info.FilePrivatePart
    $fixedProduct = $Info.ProductMajorPart, $Info.ProductMinorPart, $Info.ProductBuildPart, $Info.ProductPrivatePart
    return $Info.ProductVersion -ceq $productVersion -and $Info.FileVersion -ceq $numeric -and
        ($fixedFile -join '.') -ceq $numeric -and ($fixedProduct -join '.') -ceq $numeric
}

function Get-YangSetup([string]$Path, [string]$Hash) {
    $item = Get-Item -LiteralPath $Path
    if ($item.PSIsContainer -or $item.Attributes -band [IO.FileAttributes]::ReparsePoint -or
        $item.Name -notmatch '^yang-office-([0-9]+\.[0-9]+\.[0-9]+(?-i:-rc\.[1-9][0-9]*)?)-x64-setup\.exe\z') {
        throw 'Expected a regular Yang Office x64 setup file.'
    }
    $version = $Matches[1]
    if ($Hash -notmatch '^[a-fA-F0-9]{64}$' -or (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash -ne $Hash) {
        throw 'Installer checksum mismatch.'
    }
    if ($item.VersionInfo.ProductName -ne $product -or
        -not (Test-YangVersionInfo $item.VersionInfo $version -Setup)) {
        throw 'Installer metadata mismatch.'
    }
    return [pscustomobject]@{ Path = $item.FullName; Version = $version; SHA256 = $Hash }
}

function Invoke-YangSetupProcess([string]$Path, [string]$Arguments) {
    $proc = Start-Process -FilePath $Path -ArgumentList $Arguments -PassThru -WindowStyle Hidden
    if (-not $proc.WaitForExit(180000)) { throw 'Timed out. Discard the guest.' }
    if ($proc.ExitCode -ne 0) { throw "Process failed with exit code $($proc.ExitCode)." }
}

function Test-YangInstallation($Package) {
    $null = Get-YangSetup $Package.Path $Package.SHA256
    Invoke-YangSetupProcess $Package.Path '/S /currentuser'
    $location = (Get-ItemProperty -LiteralPath $installKey).InstallLocation
    $executable = Join-Path $location 'Yang Office.exe'
    $info = (Get-Item -LiteralPath $executable).VersionInfo
    $installed = Get-ItemProperty -LiteralPath $removeKey
    if ($info.ProductName -ne $product -or $installed.DisplayName -ne $product -or
        -not (Test-YangVersionInfo $info $Package.Version) -or
        $installed.DisplayVersion -cne $Package.Version) { throw 'Installed identity mismatch.' }
    if ($Package.Version.Contains('-rc.')) {
        # RC builds with the same core share PE digits. Check the installed CLI metadata too.
        $metadata = Join-Path $location 'resources\app.asar.unpacked\out\package.json'
        $cli = Get-Content -LiteralPath $metadata -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($cli.version -isnot [string] -or $cli.version -cne $Package.Version) {
            throw 'Installed RC version mismatch.'
        }
    }
    foreach ($key in $scheme, "$classes\YangOffice.Markdown", "$classes\YangOffice.Tabular") {
        $command = (Get-Item -LiteralPath "$key\shell\open\command").GetValue('')
        if ($command -ne ('"' + $executable + '" "%1"')) { throw 'Protocol or document command mismatch.' }
    }
    $shell = New-Object -ComObject WScript.Shell
    if (-not (Test-Path -LiteralPath $desktopLink) -or $shell.CreateShortcut($desktopLink).TargetPath -ne $executable) {
        throw 'Shortcut target mismatch.'
    }
    if (Get-Process -Name 'Yang Office' -ErrorAction SilentlyContinue) { throw 'Unexpected desktop auto-start.' }
    Invoke-YangSetupProcess (Join-Path $location 'resources\cli\yang-office.exe') '--help'
    return $location
}

$package = Get-YangSetup $Installer $Sha256
if ([bool]$PreviousInstaller -ne [bool]$PreviousSha256) { throw 'Supply both previous inputs.' }
$first = $package
if ($PreviousInstaller) {
    $first = Get-YangSetup $PreviousInstaller $PreviousSha256
    if (-not (Test-YangUpgrade $first.Version $package.Version)) { throw 'Expected an older release.' }
}
if ($Preflight) { return [pscustomobject]@{ First = $first; Final = $package; Executed = $false } }

$sandbox = [Environment]::UserName -eq 'WDAGUtilityAccount'
$runner = $env:GITHUB_ACTIONS -eq 'true' -and $env:RUNNER_ENVIRONMENT -eq 'github-hosted' -and $env:RUNNER_OS -eq 'Windows'
if (-not ($sandbox -or $runner) -or -not [Environment]::Is64BitProcess) {
    throw 'Use a disposable 64-bit Windows Sandbox or hosted Windows CI guest.'
}
$profileDir = Join-Path $env:APPDATA $product
$upstream = Join-Path $env:APPDATA 'Orca'
$upstreamHome = Join-Path $env:USERPROFILE '.orca'
$dirs = @($profileDir, $upstream, $upstreamHome)
foreach ($path in $dirs + @($installKey, $removeKey, $scheme, $otherScheme, $desktopLink,
    "$classes\YangOffice.Markdown", "$classes\YangOffice.Tabular", "HKLM:\Software\$guid")) {
    if (Test-Path -LiteralPath $path) { throw 'Guest already contains app data or registrations.' }
}
$env:ORCA_BACKGROUND_LAUNCH = '1'
$location = Test-YangInstallation $first
$stamp = [guid]::NewGuid().ToString()
foreach ($dir in $dirs) {
    $null = New-Item -Path $dir -ItemType Directory -Force
    Set-Content -LiteralPath (Join-Path $dir 'probe.txt') -Value $stamp
}
$null = New-Item -Path $otherScheme -Value $stamp
function Assert-YangPreserved {
    foreach ($dir in $dirs) {
        if ((Get-Content -LiteralPath (Join-Path $dir 'probe.txt')) -ne $stamp) { throw 'Lost profile marker.' }
    }
    if ((Get-Item -LiteralPath $otherScheme).GetValue('') -ne $stamp) { throw 'Changed upstream scheme.' }
}
if ((Test-YangInstallation $package) -ne $location) { throw 'Installation moved.' }
Assert-YangPreserved
Invoke-YangSetupProcess (Join-Path $location 'Uninstall Yang Office.exe') '/S /currentuser'
$limit = [DateTime]::UtcNow.AddSeconds(90)
foreach ($path in $removeKey, $scheme, $desktopLink, "$classes\YangOffice.Markdown",
    "$classes\YangOffice.Tabular", (Join-Path $location 'Yang Office.exe')) {
    while (Test-Path -LiteralPath $path) {
        if ([DateTime]::UtcNow -gt $limit) { throw 'Incomplete removal.' }
        Start-Sleep -Milliseconds 250
    }
}
Assert-YangPreserved
[pscustomobject]@{ SHA256 = $package.SHA256; InitialVersion = $first.Version; Version = $package.Version
    Upgrade = [bool]$PreviousInstaller; Preserved = $true; Removed = $true }
