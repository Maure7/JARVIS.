' JARVIS: abre o agente sem janela (usado pelo atalho na pasta Inicializar do Windows)
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
raiz = fs.GetParentFolderName(fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName)))
sh.CurrentDirectory = raiz
sh.Run "node """ & raiz & "\scripts\agente.mjs""", 0, False
