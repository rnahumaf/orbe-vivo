[Setup]
AppId=OrbeVivo
AppName=Orbe Vivo
AppVersion=0.4.0
DefaultDirName={localappdata}\Programs\OrbeVivo
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=OrbeVivo.ico
UninstallDisplayIcon={app}\OrbeVivo.exe
OutputDir={#Build}
OutputBaseFilename=Instalar-OrbeVivo
AppMutex=Local\OrbeVivo.Desktop
DisableProgramGroupPage=yes
CloseApplications=no
RestartApplications=no

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[InstallDelete]
; Retire somente módulos que deixaram de integrar o aplicativo.
Type: files; Name: "{app}\app\src\mind.js"
Type: files; Name: "{app}\app\src\cognition.js"
Type: files; Name: "{app}\app\src\expansion.js"
Type: files; Name: "{app}\app\src\radio.js"
Type: files; Name: "{app}\app\public\atlas.js"
Type: files; Name: "{app}\app\public\city.js"
Type: files; Name: "{app}\app\public\creature3d.js"
Type: files; Name: "{app}\app\public\fauna3d.js"
Type: files; Name: "{app}\app\public\floorplan.js"
Type: files; Name: "{app}\app\public\pose.js"
Type: files; Name: "{app}\app\public\sprites.js"
Type: files; Name: "{app}\app\public\trees3d.js"
Type: files; Name: "{app}\app\public\materials\grass_ground.jpg"
Type: files; Name: "{app}\app\src\fauna.js"
Type: files; Name: "{app}\app\src\organism.js"

[Files]
Source: "{#Build}\desktop\*"; DestDir: "{app}"; Excludes: "*.xml"; Flags: ignoreversion recursesubdirs
Source: "..\server.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "..\package.json"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "..\public\*.js"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\public\materials\*.jpg"; DestDir: "{app}\app\public\materials"; Flags: ignoreversion
Source: "..\public\index.html"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\public\expedicao.mp3"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\public\orbe.svg"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\public\*.css"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\src\*.js"; DestDir: "{app}\app\src"; Flags: ignoreversion
Source: "desktop.mjs"; DestDir: "{app}\app\windows"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Orbe Vivo"; Filename: "{app}\OrbeVivo.exe"; WorkingDir: "{app}"
