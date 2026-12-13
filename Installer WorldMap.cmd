@echo off
rem Installe WorldMap (dépendances, compilation, raccourcis Bureau + menu Démarrer)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup.ps1"
pause
