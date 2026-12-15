@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title WTU 工程财务管理系统 - 一键启动

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 22 及以上版本。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [提示] 正在安装后端及工具链依赖...
  call npm install
  if errorlevel 1 (
    echo [错误] 依赖安装失败，请检查网络或 npm 配置。
    pause
    exit /b 1
  )
)

if not exist "frontend\node_modules" (
  echo [提示] 正在安装前端依赖...
  call npm --prefix frontend install
  if errorlevel 1 (
    echo [错误] 前端依赖安装失败，请检查网络或 npm 配置。
    pause
    exit /b 1
  )
)

echo ==================================================
echo   后端 API : http://localhost:3050
echo   前端页面 : http://localhost:8051
echo   按 Ctrl+C 可同时停止前后端服务
echo ==================================================
call npm run dev:all

echo.
echo 服务已停止。
pause
endlocal
