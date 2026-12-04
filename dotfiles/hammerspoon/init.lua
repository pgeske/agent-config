-- Hammerspoon config for Handy voice dictation routing.
--
-- Right Command is handled natively by Handy (default: paste into active Relay omp
-- pane and press Enter via ~/.local/bin/handy-paste).
--
-- Shift + Right Command arms one-shot "cursor" mode (paste directly into the focused
-- app without pressing Enter) and sends SIGUSR2 to Handy, so it works both to start
-- a cursor-mode recording AND to finish an already-running recording at the cursor.

require("hs.ipc")

-- Shift + Right Command only works while Hammerspoon runs, so start it at login.
hs.autoLaunch(true)

local home = os.getenv("HOME")
local stateDir = home .. "/.local/state/handy-paste"
local modeFile = stateDir .. "/mode"
local handyLog = home .. "/Library/Logs/com.pais.handy/handy.log"

local alertStyle = {
  textSize = 18,
  radius = 10,
  fillColor = { white = 0.08, alpha = 0.85 },
  textColor = { white = 1, alpha = 0.95 },
  strokeColor = { white = 1, alpha = 0.2 },
  strokeWidth = 1,
}

local function fileExists(path)
  return hs.fs.attributes(path) ~= nil
end

local function ensureDir(dir)
  local current = ""
  for part in dir:gmatch("[^/]+") do
    current = current .. "/" .. part
    if not fileExists(current) then
      hs.fs.mkdir(current)
    end
  end
end

-- Check Handy's debug log to tell whether a recording is currently active.
-- Used only when bare Right Command is pressed while a cursor mode file exists:
--   - recording active -> bare Right Command is stopping it (keep cursor mode)
--   - idle -> previous recording was cancelled or silent (clear stale cursor mode)
local function isHandyRecording()
  local f = io.open(handyLog, "r")
  if not f then
    return false
  end

  local size = f:seek("end") or 0
  local startOffset = math.max(0, size - 8192)
  f:seek("set", startOffset)
  local tail = f:read("*a") or ""
  f:close()

  local recording = false
  for line in tail:gmatch("[^\r\n]+") do
    if line:find("TranscribeAction::start called", 1, true) then
      recording = true
    elseif
      line:find("TranscribeAction::stop called", 1, true)
      or line:find("Initiating operation cancellation", 1, true)
      or line:find("Recording stopped", 1, true)
    then
      recording = false
    end
  end

  return recording
end

local function setCursorMode()
  ensureDir(stateDir)
  local tmp = modeFile .. ".tmp"
  local f = io.open(tmp, "w")
  if f then
    f:write("cursor\n")
    f:close()
    os.rename(tmp, modeFile)
  end
  hs.alert.closeAll(0)
  hs.alert.show("Paste at cursor (no Enter)", alertStyle, nil, 1.1)
end

local function clearMode()
  os.remove(modeFile)
end

local function toggleHandy()
  -- SIGUSR2 toggles Handy's "transcribe" binding asynchronously without blocking the eventtap.
  hs.task.new("/usr/bin/pkill", nil, { "-USR2", "-x", "handy" }):start()
end

local rawMasks = hs.eventtap.event.rawFlagMasks
local rightCommandMask = rawMasks.deviceRightCommand
local leftCommandMask = rawMasks.deviceLeftCommand
local escapeKeyCode = hs.keycodes.map.escape

local state = {
  rightCmdDown = false,
  shiftChordArmed = false,
  otherKeyPressed = false,
}

local watcher = hs.eventtap.new(
  { hs.eventtap.event.types.flagsChanged, hs.eventtap.event.types.keyDown },
  function(event)
    local eventType = event:getType()

    if eventType == hs.eventtap.event.types.keyDown then
      if state.rightCmdDown then
        state.otherKeyPressed = true
      end
      -- Clear one-shot cursor mode when the user cancels Handy with Ctrl+Escape.
      if event:getKeyCode() == escapeKeyCode and event:getFlags().ctrl then
        clearMode()
      end
      return false
    end

    local rawFlags = event:rawFlags()
    local flags = event:getFlags()
    local rightCmdNow = (rawFlags & rightCommandMask) ~= 0
    local leftCmdNow = (rawFlags & leftCommandMask) ~= 0

    if rightCmdNow and not state.rightCmdDown then
      state.rightCmdDown = true
      state.otherKeyPressed = false

      local hasOtherMod = leftCmdNow or flags.ctrl or flags.alt or flags.fn
      state.shiftChordArmed = (flags.shift == true) and not hasOtherMod

      local bareRightCmd = not flags.shift and not hasOtherMod
      if bareRightCmd and fileExists(modeFile) and not isHandyRecording() then
        clearMode()
      end
    elseif not rightCmdNow and state.rightCmdDown then
      state.rightCmdDown = false
      if state.shiftChordArmed and not state.otherKeyPressed then
        setCursorMode()
        toggleHandy()
      end
      state.shiftChordArmed = false
      state.otherKeyPressed = false
    end

    return false
  end
)

watcher:start()

-- Keep a global reference so Lua's GC never collects the eventtap.
handyVoice = {
  watcher = watcher,
  setCursorMode = setCursorMode,
  clearMode = clearMode,
  isHandyRecording = isHandyRecording,
}
