using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;

namespace OrbeVivo;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        using var instance = new Mutex(true, @"Local\OrbeVivo.Desktop", out var acquired);
        if (!acquired) return;
        ApplicationConfiguration.Initialize();
        Application.Run(new Window());
    }
}

internal sealed class Window : Form
{
    private const string Origin = "http://127.0.0.1:48576";
    private Process? server;
    private bool closing;
    private readonly WebView2 browser = new()
    {
        Dock = DockStyle.Fill,
        CreationProperties = new CoreWebView2CreationProperties
        {
            UserDataFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "OrbeVivo", "WebView2"),
            IsInPrivateModeEnabled = true
        }
    };

    public Window()
    {
        Text = "Orbe Vivo · Abrindo";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        var area = Screen.PrimaryScreen!.WorkingArea;
        MinimumSize = new Size(760, 500);
        ClientSize = new Size(Math.Min(1240, area.Width - 64), Math.Min(780, area.Height - 112));
        Controls.Add(browser);
        Shown += OpenWorld;
    }

    private async void OpenWorld(object? sender, EventArgs args)
    {
        try
        {
            var command = new ProcessStartInfo("node.exe")
            {
                WorkingDirectory = Path.Combine(AppContext.BaseDirectory, "app"),
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true
            };
            command.ArgumentList.Add("windows/desktop.mjs");
            // O piloto local não usa as credenciais de instalações antigas.
            Environment.SetEnvironmentVariable("OPENROUTER_API_KEY_bichinho_virtual", null);
            Environment.SetEnvironmentVariable("OPENROUTER_API_KEY", null);
            server = Process.Start(command) ?? throw new InvalidOperationException();
            var address = await server.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(20));
            if (closing) return;
            if (address == "occupied")
            {
                Fail("A porta 48576 já está em uso. Feche o servidor local do Orbe Vivo antes de abrir o aplicativo.");
                return;
            }
            if (address != Origin) throw new InvalidOperationException();
            server.EnableRaisingEvents = true;
            server.Exited += (_, _) =>
            {
                if (IsHandleCreated && !closing)
                    BeginInvoke(() => Fail("O servidor local parou. Abra o aplicativo novamente para recuperar a missão."));
            };
            await browser.EnsureCoreWebView2Async();
            if (closing) return;
            var core = browser.CoreWebView2;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.NavigationStarting += (_, e) => e.Cancel = e.Uri != Origin + "/";
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.WebMessageReceived += (_, e) =>
            {
                if (e.Source == Origin + "/" && e.TryGetWebMessageAsString() == "ready")
                    Text = "Orbe Vivo";
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync("""
                if (window === window.top) {
                  const observer = new MutationObserver(() => {
                    if (!document.getElementById('status')?.textContent) return
                    observer.disconnect()
                    requestAnimationFrame(() => window.chrome.webview.postMessage('ready'))
                  })
                  observer.observe(document, {childList: true, subtree: true})
                }
                """);
            if (!closing) core.Navigate(Origin + "/");
        }
        catch (Exception)
        {
            Fail("Não foi possível abrir o Orbe Vivo. Confira o Node.js 22.16 ou posterior, o WebView2 e o acesso à pasta de dados.");
        }
    }

    private void Fail(string message)
    {
        if (closing) return;
        MessageBox.Show(this, message, "Orbe Vivo", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (e.Cancel || closing) return;
        closing = true;
        if (server is null) return;
        try
        {
            server.StandardInput.Close();
            server.WaitForExit(8000);
        }
        finally
        {
            server.Dispose();
        }
    }
}
