import { useState } from "react";
import { api, getToken, resolveApiBase } from "../api.js";
import Banner from "../components/Banner.jsx";

const DATASETS = [
  { id: "articles", label: "Articles" },
  { id: "categories", label: "Catégories" },
  { id: "mouvements", label: "Mouvements" },
  { id: "tout", label: "Tout le catalogue" },
];

const FORMATS = [
  { id: "csv", label: "CSV" },
  { id: "xlsx", label: "Excel (xlsx)" },
];

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function filenameFromDisposition(header, fallback) {
  const match = String(header || "").match(/filename="([^"]+)"/);
  return match ? match[1] : fallback;
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export default function TransferPage({ auth }) {
  const [dataset, setDataset] = useState("articles");
  const [format, setFormat] = useState("xlsx");
  const [importDataset, setImportDataset] = useState("articles");
  const [importFormat, setImportFormat] = useState("xlsx");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const isElectron = Boolean(window.stockApp?.isElectron);

  async function exportData(template = false) {
    setError("");
    setSuccess("");
    try {
      if (format === "csv" && dataset === "tout") {
        throw new Error("Le format CSV exporte un seul jeu de données.");
      }
      const base = await resolveApiBase();
      const params = new URLSearchParams({ dataset, format });
      if (template) params.set("template", "1");
      const response = await fetch(`${base}/api/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Export impossible.");
      }
      const blob = await response.blob();
      const filename = filenameFromDisposition(
        response.headers.get("Content-Disposition"),
        `${dataset}.${format === "csv" ? "csv" : "xlsx"}`
      );
      if (isElectron && window.stockApp.saveExportDialog) {
        const picked = await window.stockApp.saveExportDialog({
          format: format === "csv" ? "csv" : "xlsx",
          defaultPath: filename,
        });
        if (picked.canceled) return;
        await window.stockApp.writeLocalFile(picked.filePath, await blob.arrayBuffer());
        setSuccess(`Export enregistré : ${picked.filePath}`);
        return;
      }
      downloadBlob(blob, filename);
      setSuccess("Export téléchargé.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function importData() {
    setError("");
    setSuccess("");
    try {
      const payload = { dataset: importDataset, format: importFormat };
      if (isElectron && window.stockApp.openImportDialog) {
        const picked = await window.stockApp.openImportDialog({
          format: importFormat,
        });
        if (picked.canceled) return;
        const buffer = await window.stockApp.readLocalFile(picked.filePath);
        payload.contentBase64 = toBase64(buffer);
      } else {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = importFormat === "xlsx" ? ".xlsx" : ".csv,text/csv";
        const file = await new Promise((resolve) => {
          input.onchange = () => resolve(input.files[0]);
          input.click();
        });
        if (!file) return;
        payload.contentBase64 = toBase64(await file.arrayBuffer());
      }
      const result = await api("/api/import", { method: "POST", body: payload });
      setSuccess(result.message);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Import / Export</h1>
        </div>
      </header>
      <Banner error={error} success={success} />

      <div className="panel">
        <h2>Export</h2>
        <p className="muted">
          CSV et Excel s’enregistrent sur l’ordinateur.
        </p>
        <div className="form-grid">
          <label>
            Données
            <select value={dataset} onChange={(e) => setDataset(e.target.value)}>
              {DATASETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Format
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              {FORMATS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn primary" onClick={() => exportData(false)}>
            Exporter
          </button>
          {dataset !== "mouvements" && dataset !== "tout" && (
            <button className="btn" onClick={() => exportData(true)}>
              Télécharger un modèle
            </button>
          )}
        </div>
      </div>

      {auth.isAdmin && (
        <div className="panel">
          <h2>Import</h2>
          <p className="muted">
            Les articles existants sont mis à jour d’après la référence. Une
            quantité différente crée un ajustement. Les catégories manquantes
            sont créées.
          </p>
          <div className="form-grid">
            <label>
              Données
              <select
                value={importDataset}
                onChange={(e) => setImportDataset(e.target.value)}
              >
                <option value="articles">Articles</option>
                <option value="categories">Catégories</option>
              </select>
            </label>
            <label>
              Format
              <select
                value={importFormat}
                onChange={(e) => setImportFormat(e.target.value)}
              >
                {FORMATS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" onClick={importData}>
              Importer
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
