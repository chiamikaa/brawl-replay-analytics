@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Production build missing. Run npm install and npm run build first.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:4173 in your browser.
echo Keep this window open while using the application. Press Ctrl+C to stop.
python -m http.server 4173 --bind 127.0.0.1 --directory dist
