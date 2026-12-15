' Lanzador de Billetera IA para Windows.
' - Si no esta corriendo, arranca el servidor (y el bot de Telegram) en segundo plano, sin ventanas.
' - Despues abre el dashboard en el navegador, salvo que se lo llame con /fondo (inicio automatico).
Option Explicit
Dim sh, fso, carpeta, i, soloFondo
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
carpeta = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
soloFondo = (WScript.Arguments.Count > 0)

Function Responde()
  Dim h
  Responde = False
  On Error Resume Next
  Set h = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  h.setTimeouts 1000, 1000, 1000, 1000
  h.Open "GET", "http://127.0.0.1:3000/salud", False
  h.Send
  If Err.Number = 0 Then Responde = (h.Status = 200)
  On Error GoTo 0
End Function

If Not Responde() Then
  If Not fso.FolderExists(carpeta & "\logs") Then fso.CreateFolder(carpeta & "\logs")
  sh.CurrentDirectory = carpeta
  ' 0 = ventana oculta; False = no esperar a que termine
  ' Usa el Node 22 propio de la app si esta (lo descarga el instalador); si no, el del sistema.
  Dim nodo
  nodo = "node"
  If fso.FileExists(carpeta & "\.node\node.exe") Then nodo = """" & carpeta & "\.node\node.exe"""
  sh.Run "cmd /c """ & nodo & " dist\iniciar.js >> logs\billetera.log 2>&1""", 0, False
  For i = 1 To 40
    WScript.Sleep 500
    If Responde() Then Exit For
  Next
  If Not Responde() And Not soloFondo Then
    MsgBox "Billetera IA no pudo arrancar. Revisa el archivo logs\billetera.log en " & carpeta, vbExclamation, "Billetera IA"
    WScript.Quit 1
  End If
End If

If Not soloFondo Then sh.Run "http://localhost:3000"
