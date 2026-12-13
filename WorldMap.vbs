' Lance WorldMap sans fenêtre de console (utilisé par les raccourcis du Bureau et du menu Démarrer)
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "node """ & dir & "\launcher.mjs""", 0, False
