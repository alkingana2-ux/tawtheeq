@echo off
chcp 65001 >nul
title Tawtheeq — تشغيل ونشر
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-public.ps1"
