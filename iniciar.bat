@echo off
rem Abre o Cronograma em http://localhost:3000
rem Os lembretes por e-mail rodam sozinhos a cada 15 minutos enquanto esta janela estiver aberta.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao esta instalado. Baixe a versao LTS em https://nodejs.org e rode de novo.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Instalando dependencias, so na primeira vez...
  call npm install
)
echo Preparando as telas...
call npm run build
start "" http://localhost:3000
call npm start
