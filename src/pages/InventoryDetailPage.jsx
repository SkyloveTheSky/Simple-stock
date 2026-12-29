import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, formatDate, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";
import { printPage } from "../print.js";

const STATUS_LABELS = {
  en_cours: "En cours",
  valide: "Validé",
  annule: "Annulé",
};

function varianceClass(value) {
  if (value == null || value === 0) return "";
  return value < 0 ? "bad" : "ok";
}

export default function InventoryDetailPage({ auth }) {
  const { id } = useParams();
  const countRefs = useRef({});
  const [inventory, setInventory] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [filter, setFilter] = useState("tous");
  const [location, setLocation] = useState("");
  const [query, setQuery] = useState("");
  const [scan, setScan] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  function hydrate(data) {
    setInventory(data);
    const next = {};
    for (const line of data.lines) {
      next[line.productId] = {
        countedQty: line.countedQty == null ? "" : String(line.countedQty),
        note: line.note || "",
      };
    }
    setDrafts(next);
  }

  async function load() {
    hydrate(await api(`/api/inventories/${id}`));
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [id]);

  useEffect(() => {
    document.body.classList.toggle("count-mode", fullscreen);
    return () => document.body.classList.remove("count-mode");
  }, [fullscreen]);

  const editable = Boolean(auth.canMove && inventory?.status === "en_cours");

  const locations = useMemo(() => {
    if (!inventory) return [];
    return [...new Set(inventory.lines.map((line) => line.location).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "fr")
    );
  }, [inventory]);

  const visibleLines = useMemo(() => {
    if (!inventory) return [];
    const q = query.trim().toLowerCase();
    return inventory.lines.filter((line) => {
      const draft = drafts[line.productId] || {};
      const counted = draft.countedQty === "" ? null : Number(draft.countedQty);
      if (filter === "non_comptes" && counted != null && Number.isFinite(counted)) return false;
      if (filter === "ecarts") {
        if (counted == null || !Number.isFinite(counted) || counted === line.theoreticalQty) {
          return false;
        }
      }
      if (location === "none" && line.location) return false;
      if (location && location !== "none" && line.location !== location) return false;
      if (!q) return true;
      return (
        line.reference.toLowerCase().includes(q) ||
        line.name.toLowerCase().includes(q) ||
        String(line.barcode || "").toLowerCase().includes(q) ||
        String(line.location || "").toLowerCase().includes(q)
      );
    });
  }, [inventory, drafts, filter, query, location]);

  const countedCount = inventory
    ? inventory.lines.filter((line) => {
        const value = drafts[line.productId]?.countedQty;
        return value !== "" && value != null && Number.isFinite(Number(value));
      }).length
    : 0;

  const varianceCount = inventory
    ? inventory.lines.filter((line) => {
        const value = drafts[line.productId]?.countedQty;
        if (value === "" || value == null || !Number.isFinite(Number(value))) return false;
        return Number(value) !== Number(line.theoreticalQty);
      }).length
    : 0;

  const movedCount = inventory ? inventory.lines.filter((line) => line.stockMoved).length : 0;

  function updateDraft(productId, key, value) {
    setDrafts((current) => ({
      ...current,
      [productId]: { ...current[productId], [key]: value },
    }));
  }

  function focusCount(productId) {
    const input = countRefs.current[productId];
    if (input) {
      input.focus();
      input.select();
    }
  }

  function focusNext(productId) {
    const index = visibleLines.findIndex((line) => line.productId === productId);
    const next = visibleLines[index + 1];
    if (next) focusCount(next.productId);
  }

  async function scanArticle(event) {
    event.preventDefault();
    const code = scan.trim();
    if (!code || !inventory) return;
    setError("");
    try {
      const product = await api(`/api/products/lookup?code=${encodeURIComponent(code)}`);
      const line = inventory.lines.find((item) => item.productId === product.id);
      if (!line) {
        setError("Cet article n'est pas dans cet inventaire.");
        return;
      }
      setQuery("");
      setFilter("tous");
      setLocation("");
      setScan("");
      setTimeout(() => focusCount(product.id), 0);
    } catch (err) {
      setError(err.message);
    }
  }

  async function save() {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const lines = inventory.lines.map((line) => ({
        productId: line.productId,
        countedQty: drafts[line.productId]?.countedQty ?? "",
        note: drafts[line.productId]?.note ?? "",
      }));
      hydrate(
        await api(`/api/inventories/${id}/lines`, {
          method: "PATCH",
          body: { lines },
        })
      );
      setSuccess("Comptages enregistrés.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    if (!confirm("Valider cet inventaire ? Les écarts seront appliqués au stock.")) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      const lines = inventory.lines.map((line) => ({
        productId: line.productId,
        countedQty: drafts[line.productId]?.countedQty ?? "",
        note: drafts[line.productId]?.note ?? "",
      }));
      await api(`/api/inventories/${id}/lines`, {
        method: "PATCH",
        body: { lines },
      });
      hydrate(await api(`/api/inventories/${id}/validate`, { method: "POST" }));
      setSuccess("Inventaire validé. Le stock a été mis à jour.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Annuler cet inventaire ? Le stock ne sera pas modifié.")) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      hydrate(await api(`/api/inventories/${id}/cancel`, { method: "POST" }));
      setSuccess("Inventaire annulé.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`print-area ${fullscreen ? "count-screen" : ""}`}>
      <header className="page-head">
        <div>
          <h1>{inventory ? `${inventory.code} — ${inventory.name}` : "Inventaire"}</h1>
        </div>
        <div className="actions no-print">
          <button type="button" className="btn" onClick={printPage}>
            Imprimer la feuille
          </button>
          {editable && (
            <button
              type="button"
              className="btn"
              onClick={() => setFullscreen((current) => !current)}
            >
              {fullscreen ? "Quitter le plein écran" : "Mode comptage"}
            </button>
          )}
          <Link to="/inventaires">Retour aux inventaires</Link>
        </div>
      </header>
      <Banner error={error} success={success} />
      {inventory && (
        <>
          <div className="stats">
            <article>
              <small>Statut</small>
              <strong>{STATUS_LABELS[inventory.status]}</strong>
            </article>
            <article>
              <small>Périmètre</small>
              <strong>{inventory.categoryName || "Tout le catalogue"}</strong>
            </article>
            <article>
              <small>Comptés</small>
              <strong>
                {countedCount} / {inventory.lineCount}
              </strong>
            </article>
            <article>
              <small>Écarts</small>
              <strong>{varianceCount}</strong>
            </article>
          </div>
          <p className="muted">
            Ouvert le {formatDate(inventory.createdAt)} par {inventory.createdByName}.
            {inventory.validatedAt
              ? ` Validé le ${formatDate(inventory.validatedAt)} par ${inventory.validatedByName}.`
              : ""}
            {inventory.cancelledAt ? ` Annulé le ${formatDate(inventory.cancelledAt)}.` : ""}
            {inventory.notes ? ` ${inventory.notes}` : ""}
          </p>
          {movedCount > 0 && inventory.status === "en_cours" && (
            <div className="banner">
              {movedCount} article{movedCount > 1 ? "s ont" : " a"} bougé depuis l’ouverture.
              La validation appliquera la quantité comptée, pas l’écart d’origine.
            </div>
          )}
          <form
            className="panel inline-form no-print"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <label>
              Recherche
              <input value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label>
              Emplacement
              <select value={location} onChange={(e) => setLocation(e.target.value)}>
                <option value="">Tous</option>
                <option value="none">Sans emplacement</option>
                {locations.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Affichage
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="tous">Tous les articles</option>
                <option value="non_comptes">Non comptés</option>
                <option value="ecarts">Avec écart</option>
              </select>
            </label>
            {editable && (
              <label>
                Scan
                <input
                  value={scan}
                  onChange={(e) => setScan(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") scanArticle(event);
                  }}
                  placeholder="Code-barres ou référence"
                  autoComplete="off"
                />
              </label>
            )}
            {editable && (
              <div className="actions">
                <button type="button" className="btn" disabled={busy} onClick={save}>
                  Enregistrer les comptages
                </button>
                <button type="button" className="btn primary" disabled={busy} onClick={validate}>
                  Valider l’inventaire
                </button>
                <button type="button" className="btn danger" disabled={busy} onClick={cancel}>
                  Annuler
                </button>
              </div>
            )}
          </form>
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Article</th>
                  <th>Emplacement</th>
                  <th>Théorique</th>
                  <th className="no-print">Stock actuel</th>
                  <th>Compté</th>
                  <th>Écart</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {visibleLines.length === 0 && (
                  <tr>
                    <td colSpan="8">Aucun article à afficher.</td>
                  </tr>
                )}
                {visibleLines.map((line) => {
                  const draft = drafts[line.productId] || { countedQty: "", note: "" };
                  const counted =
                    draft.countedQty === "" ? null : Number(draft.countedQty);
                  const variance =
                    counted == null || !Number.isFinite(counted)
                      ? null
                      : counted - line.theoreticalQty;
                  return (
                    <tr key={line.productId}>
                      <td>{line.reference}</td>
                      <td>
                        <Link to={`/articles/${line.productId}`}>{line.name}</Link>
                      </td>
                      <td>{line.location || "—"}</td>
                      <td>{formatQty(line.theoreticalQty, line.unit)}</td>
                      <td className="no-print">
                        {formatQty(line.currentQty, line.unit)}
                        {line.stockMoved ? " *" : ""}
                      </td>
                      <td>
                        {editable ? (
                          <input
                            ref={(node) => {
                              countRefs.current[line.productId] = node;
                            }}
                            className="count-input"
                            type="number"
                            min="0"
                            step="0.01"
                            value={draft.countedQty}
                            onChange={(e) =>
                              updateDraft(line.productId, "countedQty", e.target.value)
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                focusNext(line.productId);
                              }
                            }}
                          />
                        ) : draft.countedQty === "" ? (
                          "—"
                        ) : (
                          formatQty(draft.countedQty, line.unit)
                        )}
                      </td>
                      <td className={`pill ${varianceClass(variance)}`}>
                        {variance == null ? "—" : formatQty(variance, line.unit)}
                      </td>
                      <td>
                        {editable ? (
                          <input
                            value={draft.note}
                            onChange={(e) =>
                              updateDraft(line.productId, "note", e.target.value)
                            }
                          />
                        ) : (
                          line.note || "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
