@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo.
echo ========================================
echo   托盘装载计算器 - 局域网分享
echo ========================================
echo.

where python >nul 2>&1
if errorlevel 1 (
  echo [错误] 未找到 Python，请先安装 Python 3
  echo 下载: https://www.python.org/downloads/
  pause
  exit /b 1
)

echo 本机 IPv4 地址（同事用下面任一地址访问）:
echo.
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do echo   http://%%a:8765
echo.
echo 注意:
echo   - 同事需与你在同一公司 WiFi / 内网
echo   - 不要用 localhost，要用上面的 IP
echo   - 关闭本窗口即停止服务
echo   - 首次使用图片识别需联网下载 OCR 模型
echo.
echo 正在启动服务...
echo.

python -m http.server 8765 --bind 0.0.0.0

pause
