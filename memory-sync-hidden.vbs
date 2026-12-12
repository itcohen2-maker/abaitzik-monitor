' Runs memory-sync.js (next to this file) with no window. Written by memory-sync.js --install
d = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "node """ & d & "\memory-sync.js""", 0, True
