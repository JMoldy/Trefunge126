@echo off
rem  run.bat - run a Funge program with Node. Needs Node.js installed (see node\README.txt).
rem  Drag a .b98 or .tf126 file onto this file, or from a command prompt:
rem      run.bat program.b98 [options]        (options: node\funge.js --help)
rem  The program's own folder is the working folder, so i and o find files next to it.
setlocal
if "%~1"=="" goto usage
set "HERE=%~dp0"
set "PROG=%~f1"
pushd "%~dp1"
shift
node "%HERE%..\node\funge.js" %1 %2 %3 %4 %5 %6 %7 %8 "%PROG%"
set "RC=%ERRORLEVEL%"
popd
echo.
echo [finished, exit code %RC%]
echo %cmdcmdline% | find /i "/c" >nul && pause
exit /b %RC%
:usage
echo Drag a .b98 or .tf126 file onto run.bat, or run:  run.bat program.b98 [options]
echo Options: node ..\node\funge.js --help
echo %cmdcmdline% | find /i "/c" >nul && pause
exit /b 1
