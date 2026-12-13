@echo off
chcp 65001 >nul
title PAINEL DO SERVIDOR - Gerador de EXE
cd /d "%~dp0"

echo ============================================================
echo    PAINEL DO SERVIDOR  -  RPG MAKER MV ONLINE
echo    Gerador de EXE  (V1.0.0)
echo ============================================================
echo.
echo Este programa vai instalar os componentes necessarios e
echo gerar o arquivo  PainelServidor.exe
echo.
echo Componentes que serao verificados / instalados:
echo    [Python]   PyInstaller   (transforma o painel em .exe)
echo    [Node.js]  socket.io     (motor do servidor do jogo)
echo.
echo ------------------------------------------------------------
echo.

REM ------------------------------------------------------------
echo [1/6] Verificando o Python...
set "PY=python"
%PY% --version >nul 2>&1
if not errorlevel 1 goto py_ok
set "PY=py -3"
%PY% --version >nul 2>&1
if not errorlevel 1 goto py_ok
echo.
echo ERRO: Python nao foi encontrado neste computador.
echo Instale em python.org e marque "Add Python to PATH" na instalacao.
echo.
pause
exit /b 1
:py_ok
echo       Python encontrado.
%PY% -c "import tkinter" >nul 2>&1
if not errorlevel 1 goto tk_ok
echo.
echo ERRO: o Python instalado nao tem o componente de janelas (tkinter).
echo Reinstale o Python e deixe marcada a opcao "tcl/tk and IDLE".
echo.
pause
exit /b 1
:tk_ok
echo.

REM ------------------------------------------------------------
echo [2/6] Instalando componentes Python necessarios...
%PY% -m pip install --upgrade pyinstaller
if errorlevel 1 goto pip_fail
echo       Componentes Python instalados.
echo.

REM ------------------------------------------------------------
echo [3/6] Verificando o Node.js...
node --version >nul 2>&1
if not errorlevel 1 goto node_found
echo.
echo ERRO: Node.js nao foi encontrado. Instale a versao LTS em nodejs.org
echo e execute este arquivo de novo.
echo.
pause
exit /b 1
:node_found
set "NODEMAJOR=0"
for /f "tokens=1 delims=v." %%a in ('node --version') do set "NODEMAJOR=%%a"
if %NODEMAJOR% GEQ 22 goto node_ok
echo.
echo ERRO: seu Node.js e muito antigo. O servidor precisa da versao 22 ou mais nova.
echo Baixe a versao LTS em nodejs.org e execute este arquivo de novo.
echo.
pause
exit /b 1
:node_ok
echo       Node.js versao %NODEMAJOR% encontrado.
echo.

REM ------------------------------------------------------------
echo [4/6] Localizando a pasta do servidor...
set "SRV="
if exist "%~dp0..\Servidor\server.js" set "SRV=%~dp0..\Servidor"
if exist "%~dp0Servidor\server.js" set "SRV=%~dp0Servidor"
if defined SRV goto srv_ok
echo       Nao encontrei a pasta do servidor automaticamente.
set /p SRV=Cole aqui o caminho da pasta onde esta o server.js: 
set "SRV=%SRV:"=%"
if exist "%SRV%\server.js" goto srv_ok
echo.
echo ERRO: nao existe server.js em "%SRV%"
echo.
pause
exit /b 1
:srv_ok
echo       Pasta do servidor: %SRV%
echo.

REM ------------------------------------------------------------
echo [5/6] Instalando componentes do servidor (Node.js)...
pushd "%SRV%"
call npm install --no-audit --no-fund
if errorlevel 1 (
    popd
    goto npm_fail
)
popd
echo       Componentes do servidor instalados.
echo.

REM ------------------------------------------------------------
echo [6/6] Gerando o PainelServidor.exe (pode levar 1 a 2 minutos)...
if not exist "icone.ico" goto icon_missing
if not exist "icone_64.png" goto icon_missing
%PY% -m PyInstaller --noconfirm --clean --onefile --noconsole --name PainelServidor --icon icone.ico --add-data "icone.ico;." --add-data "icone_64.png;." painel_servidor.py
if errorlevel 1 goto build_fail

echo.
echo ============================================================
echo    PRONTO!  Tudo instalado e o EXE foi gerado com sucesso.
echo.
echo    Arquivo:  %~dp0dist\PainelServidor.exe
echo ============================================================
echo.
echo Dica: o painel procura a pasta do servidor sozinho. Se voce
echo mover o .exe para outro lugar, escolha a pasta em Configuracoes.
echo Se o icone do .exe parecer o antigo, e o cache do Windows:
echo copie o .exe para outro lugar ou reinicie o Explorador.
echo.
explorer "%~dp0dist"
pause
exit /b 0

:pip_fail
echo.
echo ERRO ao instalar os componentes Python. Verifique sua internet.
echo.
pause
exit /b 1

:npm_fail
echo.
echo ERRO ao instalar os componentes do servidor. Verifique sua internet.
echo.
pause
exit /b 1

:icon_missing
echo.
echo ERRO: faltam os arquivos icone.ico e icone_64.png nesta pasta.
echo Coloque os dois na mesma pasta do painel_servidor.py e tente de novo.
echo.
pause
exit /b 1

:build_fail
echo.
echo ERRO ao gerar o EXE. Role a tela para cima para ver a mensagem de erro.
echo.
pause
exit /b 1
