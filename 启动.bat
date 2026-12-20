@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install --no-audit --no-fund
)
echo ==========================================
echo   班长工作台（对外演示版）启动中...
echo   启动后会自动打开浏览器，若没打开请访问：
echo   http://localhost:8756
echo   关闭此窗口即停止服务。
echo ==========================================
node --no-warnings index.js
pause
