[Setup]
AppId=OrbeVivo
AppName=Orbe Vivo
AppVersion=0.1.0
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

[Files]
Source: "{#Build}\desktop\*"; DestDir: "{app}"; Excludes: "*.xml"; Flags: ignoreversion recursesubdirs
Source: "..\server.js"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "..\package.json"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}\app"; Flags: ignoreversion
Source: "..\public\*.js"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\public\materials\*.jpg"; DestDir: "{app}\app\public\materials"; Flags: ignoreversion
Source: "..\public\index.html"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\public\style.css"; DestDir: "{app}\app\public"; Flags: ignoreversion
Source: "..\src\*.js"; DestDir: "{app}\app\src"; Flags: ignoreversion
Source: "desktop.mjs"; DestDir: "{app}\app\windows"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Orbe Vivo"; Filename: "{app}\OrbeVivo.exe"; WorkingDir: "{app}"
