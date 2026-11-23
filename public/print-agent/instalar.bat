@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Instalar agente de impressao - Passaporte Burguer
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo O Node.js nao esta instalado neste computador.
  echo Baixe a versao LTS em https://nodejs.org , instale e de dois cliques neste arquivo de novo.
  echo.
  pause
  exit /b 1
)
node agente-impressao.mjs --install
echo.
pause
