# Opens Cerberus from its shortcut on Windows and watches the screen while it
# does. The only window that may appear is Cerberus's own: no console, not
# for a moment, not even while the window rebuilds itself after an update.
#
# The app window's other tests ask the app what it is doing. This one looks at
# what Windows actually puts on the screen, which is what a player sees.
#
# Run it after the starter has run once in this copy (that makes the
# shortcut), with the same data folder and port the starter was given:
#   pwsh tests/app/no-console.ps1 -Data <folder> -Port <port>

param(
  [Parameter(Mandatory = $true)][string]$Data,
  [Parameter(Mandatory = $true)][int]$Port
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$logFile = Join-Path $Data "logs\cerberus.log"

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class OnScreen {
  delegate bool Each(IntPtr window, IntPtr unused);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr unused);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder into, int room);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder into, int room);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);

  // Every window that is shown right now, as "handle|class|process|title".
  public static List<string> Windows() {
    var found = new List<string>();
    EnumWindows((window, unused) => {
      if (IsWindowVisible(window)) {
        var kind = new StringBuilder(256);
        GetClassName(window, kind, 256);
        var title = new StringBuilder(256);
        GetWindowText(window, title, 256);
        uint process;
        GetWindowThreadProcessId(window, out process);
        found.Add(window.ToInt64() + "|" + kind + "|" + process + "|" + title);
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@

# A console is one of these two kinds of window: the old console host, or Windows Terminal.
$consoleKinds = @("ConsoleWindowClass", "CASCADIA_HOSTING_WINDOW_CLASS")

function Get-Handles {
  $set = New-Object 'System.Collections.Generic.HashSet[string]'
  foreach ($w in [OnScreen]::Windows()) { [void]$set.Add($w.Split('|')[0]) }
  return ,$set
}

# Looks at the screen about 25 times a second until $Done says so, and
# answers every window that appeared meanwhile.
function Watch-Screen([scriptblock]$Done, [int]$Seconds) {
  $before = Get-Handles
  $seen = @{}
  $end = (Get-Date).AddSeconds($Seconds)
  $finished = $false
  while ((Get-Date) -lt $end) {
    foreach ($w in [OnScreen]::Windows()) {
      $handle = $w.Split('|')[0]
      if (-not $before.Contains($handle)) { $seen[$handle] = $w }
    }
    if (& $Done) { $finished = $true; break }
    Start-Sleep -Milliseconds 40
  }
  return [pscustomobject]@{ Finished = $finished; Windows = [string[]]@($seen.Values) }
}

# PowerShell hands back a list of one as the thing itself, so every caller wraps the answer in @( ).
function Get-Consoles($windows) {
  return @($windows) | Where-Object { $consoleKinds -contains ([string]$_).Split('|')[1] }
}

function Get-LogText {
  # An empty file reads as nothing at all; [string] makes that "".
  if (Test-Path $logFile) { return [string](Get-Content $logFile -Raw) }
  return ""
}

function Get-OurApps($program) {
  return Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $program }
}

# ---- 0. the watcher sees a console when there is one --------------------------------
#
# A test that cannot fail proves nothing. So first a console is opened on
# purpose, and the watcher has to notice it.

$control = Start-Process cmd.exe -ArgumentList '/c', 'ping -n 3 127.0.0.1 >nul' -PassThru
$look = Watch-Screen { $control.HasExited } 30
$controlConsoles = @(Get-Consoles $look.Windows)
if ($controlConsoles.Count -eq 0) {
  throw "The watcher did not see a console that was opened on purpose, so it cannot tell whether Cerberus opens one. Windows seen: $($look.Windows -join '; ')"
}
Write-Host "The watcher works: it saw the console opened on purpose ($(([string]$controlConsoles[0]).Split('|')[1]))."

# ---- the shortcut -------------------------------------------------------------------

$shortcutFile = Join-Path $root "Cerberus.lnk"
if (-not (Test-Path $shortcutFile)) { throw "The starter left no shortcut at $shortcutFile." }
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcutFile)
$program = $shortcut.TargetPath
Write-Host "The shortcut opens: $program $($shortcut.Arguments)"
if (-not $program.EndsWith("electron.exe")) { throw "The shortcut does not point at the window's own program." }
if ($shortcut.Arguments -notlike "*--cerberus-port=$Port*") { throw "The shortcut does not carry the port the starter was given ($Port)." }
if ($shortcut.Arguments -notlike "*--cerberus-data=*") { throw "The shortcut does not carry the data folder the starter was given." }

# ---- 1. opened from the shortcut: only Cerberus's own window ------------------------
#
# Nothing in this step's environment says which Cerberus this is: the ports
# and the folder come from the shortcut alone.

foreach ($name in "CERBERUS_PORT", "CERBERUS_OUTSIDE_PORT", "CERBERUS_DATA", "CERBERUS_NO_UPDATE") { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }

$logBefore = (Get-LogText).Length
$app = Start-Process -FilePath $program -ArgumentList ($shortcut.Arguments + " --check") -WorkingDirectory $shortcut.WorkingDirectory -PassThru
$look = Watch-Screen { $app.HasExited } 120
if (-not $look.Finished) { throw "Opened from its shortcut, Cerberus did not finish its check in two minutes." }
$app.WaitForExit()
Write-Host "Windows that appeared: $($look.Windows -join '; ')"
$consoles = @(Get-Consoles $look.Windows)
if ($consoles.Count -gt 0) { throw "A console appeared when Cerberus was opened from its shortcut: $($consoles -join '; ')" }
if (@($look.Windows | Where-Object { $_.Split('|')[1] -like "Chrome_WidgetWin*" }).Count -eq 0) { throw "Cerberus's own window never appeared." }
if ($app.ExitCode -ne 0) { throw "Opened from its shortcut, Cerberus did not pass its own check: it ended with $($app.ExitCode)." }
$said = (Get-LogText).Substring($logBefore)
if ($said -notlike "*Check passed: the window shows Cerberus from port $Port*") { throw "The check did not pass on port $Port. The log said: $said" }
Write-Host "1. Opened from the shortcut: Cerberus's window and nothing else. No console."

# ---- 2. the code is newer than the build: the window rebuilds, still no console -----

$touched = Get-Date
(Get-Item (Join-Path $root "src\shared\shell.ts")).LastWriteTime = $touched
$logBefore = (Get-LogText).Length
$app = Start-Process -FilePath $program -ArgumentList ($shortcut.Arguments + " --check") -WorkingDirectory $shortcut.WorkingDirectory -PassThru
# The first run builds and starts the app over; the second run does the check and ends.
$look = Watch-Screen {
  $now = (Get-LogText)
  ($now.Length -gt $logBefore) -and ($now.Substring($logBefore) -like "*Check passed*") -and (@(Get-OurApps $program).Count -eq 0)
} 240
$said = (Get-LogText).Substring($logBefore)
Write-Host "Windows that appeared: $($look.Windows -join '; ')"
if (-not $look.Finished) { throw "With newer code, Cerberus did not rebuild and pass its check in four minutes. The log said: $said" }
$consoles = @(Get-Consoles $look.Windows)
if ($consoles.Count -gt 0) { throw "A console appeared while the window rebuilt itself: $($consoles -join '; ')" }
if ($said -notlike "*Getting the new version ready*") { throw "The window did not say it was getting the new version ready. The log said: $said" }
if ($said -notlike "*Built. Starting again with the new version.*") { throw "The window did not start over after building. The log said: $said" }
$stamp = Get-Item (Join-Path $root "dist\.built")
if ($stamp.LastWriteTime -lt $touched) { throw "The build is not newer than the code that was changed." }
Write-Host "2. With newer code: the window rebuilt itself out of sight and started over. No console."

# ---- 3. the update needs new packages: a console does that one job, and goes --------
#
# Fetching packages replaces the window's own program, so the window cannot do
# it. It closes, Cerberus.bat fetches in a console where it can be watched,
# and Cerberus opens again. Here the console is meant to appear, and meant to
# be gone at the end.

$touched = Get-Date
(Get-Item (Join-Path $root "package-lock.json")).LastWriteTime = $touched
$logBefore = (Get-LogText).Length
# In place of pressing "Fetch them now" on the page the window shows.
$env:CERBERUS_WHEN_PACKAGES = "fetch"
$app = Start-Process -FilePath $program -ArgumentList ($shortcut.Arguments + " --check") -WorkingDirectory $shortcut.WorkingDirectory -PassThru
$look = Watch-Screen {
  $now = (Get-LogText)
  ($now.Length -gt $logBefore) -and ($now.Substring($logBefore) -like "*Check passed*") -and (@(Get-OurApps $program).Count -eq 0)
} 600
Remove-Item Env:CERBERUS_WHEN_PACKAGES
$said = (Get-LogText).Substring($logBefore)
Write-Host "Windows that appeared: $($look.Windows -join '; ')"
if (-not $look.Finished) { throw "After handing over to fetch packages, Cerberus did not open again and pass its check in ten minutes. The log said: $said" }
if ($said -notlike "*Handing over to Cerberus.bat*") { throw "The window did not hand over. The log said: $said" }
$installed = Get-Item (Join-Path $root "node_modules\.package-lock.json")
if ($installed.LastWriteTime -lt $touched) { throw "The packages were not fetched again." }
$consoles = @(Get-Consoles $look.Windows)
if ($consoles.Count -eq 0) { throw "The fetching was not shown anywhere: no console appeared." }
Start-Sleep -Seconds 3
$handles = @($consoles | ForEach-Object { ([string]$_).Split('|')[0] })
$left = @([OnScreen]::Windows() | Where-Object { $handles -contains ([string]$_).Split('|')[0] })
if ($left.Count -gt 0) { throw "The console that did the fetching is still open: $($left -join '; ')" }
Write-Host "3. With new packages wanted: the window handed over, a console fetched them and closed, and Cerberus opened again."
