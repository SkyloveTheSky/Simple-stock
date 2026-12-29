import { useEffect, useState } from "react";
import { api, CURRENCIES, getToken, resolveApiBase } from "../api.js";
import Banner from "../components/Banner.jsx";

export default function SettingsPage({ onReload, onRestored }) {
  const [organizationName, setOrganizationName] = useState("");
  const [currency, setCurrency] = useState("MGA");
  const [currencies, setCurrencies] = useState(CURRENCIES);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const isElectron = Boolean(window.stockApp?.isElectron);

  useEffect(() => {
    api("/api/settings")
      .then((data) => {
        setOrganizationName(data.organizationName);
        setCurrency(data.currency || "MGA");
        if (data.currencies?.length) setCurrencies(data.currencies);
      })
      .catch((err) => setError(err.message));
  }, []);

  async function saveSettings(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      await api("/api/settings", {
        method: "PATCH",
        body: { organizationName, currency },
      });
      setSuccess("Paramètres enregistrés.");
      await onReload();
    } catch (err) {
      setError(err.message);
    }
  }

  async function loadDemo() {
    setError("");
    setSuccess("");
    try {
      await api("/api/demo", { method: "POST" });
      setSuccess("Jeu de démonstration chargé. Comptes : magasinier / magasinier et consultation / consultation.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function backup() {
    setError("");
    setSuccess("");
    try {
      const base = await resolveApiBase();
      const response = await fetch(`${base}/api/backup`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!response.ok) throw new Error("Sauvegarde impossible.");
      const blob = await response.blob();
      if (isElectron && window.stockApp.saveBackupDialog) {
        const result = await window.stockApp.saveBackupDialog();
        if (result.canceled) return;
        const buffer = await blob.arrayBuffer();
        await window.stockApp.writeLocalFile(result.filePath, buffer);
        setSuccess(`Sauvegarde écrite : ${result.filePath}`);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "stock-sauvegarde.db";
      link.click();
      URL.revokeObjectURL(url);
      setSuccess("Sauvegarde téléchargée.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function restore() {
    setError("");
    setSuccess("");
    try {
      let buffer;
      if (isElectron && window.stockApp.restoreBackupDialog) {
        const picked = await window.stockApp.restoreBackupDialog();
        if (picked.canceled) return;
        buffer = await window.stockApp.readLocalFile(picked.filePath);
      } else {
        if (!confirm("La restauration remplace toutes les données actuelles. Continuer ?")) {
          return;
        }
        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".db";
        const file = await new Promise((resolve) => {
          input.onchange = () => resolve(input.files[0]);
          input.click();
        });
        if (!file) return;
        buffer = await file.arrayBuffer();
      }
      const base = await resolveApiBase();
      const response = await fetch(`${base}/api/restore`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${getToken()}`,
          "Content-Type": "application/octet-stream",
        },
        body: buffer,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Restauration impossible.");
      setSuccess(data.message);
      if (onRestored) onRestored();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Paramètres</h1>
        </div>
      </header>
      <Banner error={error} success={success} />
      <form className="panel form-grid" onSubmit={saveSettings}>
        <label>
          Nom de l’organisation
          <input
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
          />
        </label>
        <label>
          Devise
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary">Enregistrer</button>
      </form>

      <div className="panel">
        <h2>Sauvegarde</h2>
        <p className="muted">
          Les données restent sur cet ordinateur. Faites une sauvegarde régulière
          et conservez le fichier en lieu sûr.
        </p>
        <div className="row">
          <button className="btn primary" onClick={backup}>
            Sauvegarder
          </button>
          <button className="btn" onClick={restore}>
            Restaurer
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>Démonstration</h2>
        <p className="muted">
          Charge un petit catalogue d’exemple si aucun article n’existe encore.
        </p>
        <button className="btn" onClick={loadDemo}>
          Charger les données de démonstration
        </button>
      </div>
    </section>
  );
}
