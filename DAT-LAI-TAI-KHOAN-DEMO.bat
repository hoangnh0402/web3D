@echo off
rem SEELAB - dat lai 4 tai khoan demo ve mat khau trong tai lieu. Bam dup vao tep nay.
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\demo\dat-lai-tai-khoan.ps1"
if not defined LABFOURT_NO_PAUSE pause
