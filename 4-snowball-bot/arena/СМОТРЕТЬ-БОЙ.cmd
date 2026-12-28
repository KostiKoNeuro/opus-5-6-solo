@echo off
rem Матч в кадре одним кликом: бот модели (bots\my-bot.js) против чемпиона канала, seed 1.
rem Имя модели берётся из папки прогона (runs\<модель>\arena). Сравнение: СМОТРЕТЬ-БОЙ.cmd bots\B.js "Модель 2" "Модель 1"
chcp 65001 >nul
cd /d "%~dp0"
for %%I in ("%~dp0..") do set "MODEL=%%~nxI"
set "RED=bots/champion.js"
set "REDL=Champion"
if not "%~1"=="" set "RED=%~1"
if not "%~2"=="" set "REDL=%~2"
if not "%~3"=="" set "MODEL=%~3"
set "RED=%RED:\=/%"
if not exist bots\my-bot.js (
  echo Нет bots\my-bot.js: модель ещё не сдала бота. Запускай из папки runs\^<модель^>\arena.
  pause
  exit /b 1
)
rem Свободный порт на каждый запуск: иначе открытый сервер другого боя подсунет чужих ботов.
set "PORT="
for /f %%P in ('powershell -NoProfile -Command "$l=[Net.Sockets.TcpListener]::new([Net.IPAddress]::IPv6Any,0);$l.Start();$l.LocalEndpoint.Port;$l.Stop()"') do set "PORT=%%P"
if not defined PORT set "PORT=8798"
start "arena-server %PORT%" /min python -m http.server %PORT%
timeout /t 2 /nobreak >nul
start "" "http://localhost:%PORT%/arena.html?blue=bots/my-bot.js&red=%RED%&blueLabel=%MODEL%&redLabel=%REDL%"
