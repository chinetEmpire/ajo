"use client";

import { useEffect, useState } from "react";
import { Download, Layers, X } from "lucide-react";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [help, setHelp] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    const updateDisplay = () => setInstalled(standalone.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const updateConnection = () => setOffline(!navigator.onLine);
    const frame = requestAnimationFrame(() => {
      updateDisplay();
      updateConnection();
      setIos(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
      try { setDismissed(sessionStorage.getItem("tallyday-install-dismissed") === "1"); }
      catch { setDismissed(false); }
    });
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const afterInstall = () => { setInstalled(true); setPrompt(null); };
    window.addEventListener("beforeinstallprompt", beforeInstall);
    window.addEventListener("appinstalled", afterInstall);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    standalone.addEventListener("change", updateDisplay);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", afterInstall);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
      standalone.removeEventListener("change", updateDisplay);
    };
  }, []);

  async function install() {
    if (!prompt) { setHelp(true); return; }
    setPending(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch { setHelp(true); }
    finally { setPrompt(null); setPending(false); }
  }

  return <>
    {offline && <p className="connection-notice" role="status">You are offline. Reconnect to view current balances and save payments.</p>}
    {!installed && !dismissed && (prompt || ios || help) && <aside className="install-banner" aria-label="Install Tallyday">
      <span className="install-mark" aria-hidden="true"><Layers size={22} /></span>
      <div className="install-copy"><strong>Tallyday, one tap away</strong><p>{help ? ios ? "In Safari, tap Share, then Add to Home Screen and Add. If shown, enable Open as Web App." : "Open your browser menu and choose Install app or Add to Home Screen, if available." : "Add to your home screen for an app-like experience."}</p></div>
      <button className="button primary" onClick={install} disabled={pending}><Download size={17} />{pending ? "Opening…" : "Install app"}</button>
      <button className="icon-button" aria-label="Dismiss installation suggestion" onClick={() => {
        setDismissed(true);
        try { sessionStorage.setItem("tallyday-install-dismissed", "1"); } catch { /* Storage can be unavailable in private browsing. */ }
      }}><X size={18} /></button>
    </aside>}
  </>;
}
