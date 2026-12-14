@echo off
chcp 65001 >nul
title GuayGo - Panel del proyecto
cd /d "%~dp0"

rem Java 21 for Android builds (Android Studio's own JDK as fallback)
if exist "C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot\bin\java.exe" set "JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot"
if not defined JAVA_HOME if exist "C:\Program Files\Android\Android Studio\jbr\bin\java.exe" set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"

if not exist node_modules (
  echo Instalando dependencias por primera vez...
  call npm install || goto :error
)

:menu
cls
echo.
echo   ==========================================
echo              G U A Y G O
echo   ==========================================
echo    La app ya funciona en la nube:
echo    https://guaygo-app.web.app
echo   ------------------------------------------
echo    1. Abrir la web
echo    2. Publicar cambios de la web (Firebase Hosting + reglas)
echo    3. Generar APK de Android (firmado)
echo    4. Generar paquete para Xcode (iOS)
echo    5. Crear o refrescar la liga demo
echo    6. Borrar la liga demo
echo    7. Probar la app en esta PC (modo desarrollo)
echo    8. Abrir la consola de Firebase
echo    0. Salir
echo   ------------------------------------------
set /p op="  Elige una opcion: "

if "%op%"=="1" start "" https://guaygo-app.web.app & goto menu
if "%op%"=="2" goto deploy
if "%op%"=="3" goto apk
if "%op%"=="4" goto ios
if "%op%"=="5" goto demo
if "%op%"=="6" goto demodel
if "%op%"=="7" goto dev
if "%op%"=="8" start "" https://console.firebase.google.com/project/guaygo-app/overview & goto menu
if "%op%"=="0" exit /b 0
goto menu

:deploy
echo.
call npx firebase login:list | findstr /C:"Logged in" >nul || call npx firebase login
call npm run deploy || goto :error
echo.
echo  Listo: https://guaygo-app.web.app
pause
goto menu

:apk
echo.
call npm run cap:sync || goto :error
pushd android
call gradlew.bat assembleRelease || (popd & goto :error)
popd
if not exist dist-android mkdir dist-android
copy /Y "android\app\build\outputs\apk\release\app-release.apk" "dist-android\GuayGo.apk" >nul
echo.
echo  APK listo: %cd%\dist-android\GuayGo.apk
explorer dist-android
pause
goto menu

:ios
echo.
call npm run ios:package || goto :error
echo.
echo  Paquete listo: %cd%\dist-ios\GuayGo-iOS.zip  (enviaselo al cliente)
explorer dist-ios
pause
goto menu

:demo
echo.
call node scripts\seed-demo.mjs || goto :error
pause
goto menu

:demodel
echo.
set /p ok="  Seguro que quieres borrar los jugadores demo? (s/n): "
if /i not "%ok%"=="s" goto menu
call node scripts\seed-demo.mjs --delete
pause
goto menu

:dev
echo.
echo  Abriendo http://localhost:5173 (cierra esta ventana para detener)
start "" http://localhost:5173
call npm run dev
goto menu

:error
echo.
echo  *** Algo fallo. Revisa el mensaje de arriba. ***
pause
goto menu
