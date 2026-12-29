import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, formatDate, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";
import ProductPicker from "../components/ProductPicker.jsx";
import { printPage } from "../print.js";

const TYPE_LABELS = {
  reception: "Bon de réception",
  preparation: "Bon de préparation",
};

const STATUS_LABELS = {
  brouillon: "Brouillon",
  valide: "Validé",
  annule: "Annulé",
};

export default function DocumentDetailPage({ auth }) {
  const { id } = useParams();
  const [document, setDocument] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierName, setSupplierName] = useState("");
  const [documentDate, setDocumentDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([]);
  const [product, setProduct] = useState(null);
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  function hydrate(data) {
    setDocument(data);
    setSupplierName(data.supplierName || "");
    setDocumentDate(data.documentDate || "");
    setNotes(data.notes || "");
    setLines(
      data.lines.map((line) => ({
        productId: line.productId,
        reference: line.reference,
        name: line.name,
        unit: line.unit,
        location: line.location,
        quantity: line.quantity,
        currentQty: line.currentQty,
      }))
    );
  }

  async function load() {
    const [detail, supplierList] = await Promise.all([
      api(`/api/documents/${id}`),
      api("/api/suppliers"),
    ]);
    hydrate(detail);
    setSuppliers(supplierList);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [id]);

  const editable = Boolean(auth.canMove && document?.status === "brouillon");

  function addLine() {
    setError("");
    if (!product) {
      setError("Choisissez un article.");
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Indiquez une quantité positive.");
      return;
    }
    if (lines.some((line) => line.productId === product.id)) {
      setError("Cet article est déjà sur le bon.");
      return;
    }
    setLines((current) => [
      ...current,
      {
        productId: product.id,
        reference: product.reference,
        name: product.name,
        unit: product.unit,
        location: product.location,
        quantity: qty,
        currentQty: product.quantity,
      },
    ]);
    setProduct(null);
    setQuantity("");
  }

  async function save() {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      hydrate(
        await api(`/api/documents/${id}`, {
          method: "PATCH",
          body: {
            supplierName,
            documentDate,
            notes,
            lines: lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
            })),
          },
        })
      );
      setSuccess("Bon enregistré.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    if (!confirm("Valider ce bon ? Le stock sera mis à jour.")) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await api(`/api/documents/${id}`, {
        method: "PATCH",
        body: {
          supplierName,
          documentDate,
          notes,
          lines: lines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
          })),
        },
      });
      hydrate(await api(`/api/documents/${id}/validate`, { method: "POST" }));
      setSuccess(
        document.type === "reception"
          ? "Réception validée. Les articles sont entrés en stock."
          : "Préparation validée. Les articles sont sortis du stock."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Annuler ce brouillon ?")) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      hydrate(await api(`/api/documents/${id}/cancel`, { method: "POST" }));
      setSuccess("Bon annulé.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="print-area">
      <header className="page-head">
        <div>
          <h1>
            {document ? `${document.code} — ${TYPE_LABELS[document.type]}` : "Bon"}
          </h1>
        </div>
        <div className="actions no-print">
          <button type="button" className="btn" onClick={printPage}>
            Imprimer
          </button>
          <Link to="/bons">Retour aux bons</Link>
        </div>
      </header>
      <Banner error={error} success={success} />
      {document && (
        <>
          <div className="stats">
            <article>
              <small>Statut</small>
              <strong>{STATUS_LABELS[document.status]}</strong>
            </article>
            <article>
              <small>Date</small>
              <strong>{document.documentDate}</strong>
            </article>
            <article>
              <small>Lignes</small>
              <strong>{lines.length}</strong>
            </article>
            <article>
              <small>Créé par</small>
              <strong>{document.createdByName}</strong>
            </article>
          </div>
          <p className="muted">
            Ouvert le {formatDate(document.createdAt)}.
            {document.validatedAt
              ? ` Validé le ${formatDate(document.validatedAt)} par ${document.validatedByName}.`
              : ""}
            {document.cancelledAt ? ` Annulé le ${formatDate(document.cancelledAt)}.` : ""}
          </p>
          <div className="panel form-grid">
            {document.type === "reception" && (
              <label>
                Fournisseur
                <input
                  list="suppliers"
                  value={supplierName}
                  disabled={!editable}
                  onChange={(e) => setSupplierName(e.target.value)}
                />
                <datalist id="suppliers">
                  {suppliers.map((item) => (
                    <option key={item.id} value={item.name} />
                  ))}
                </datalist>
              </label>
            )}
            <label>
              Date
              <input
                type="date"
                value={documentDate}
                disabled={!editable}
                onChange={(e) => setDocumentDate(e.target.value)}
              />
            </label>
            <label className="span-2">
              Notes
              <input
                value={notes}
                disabled={!editable}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>
          {editable && (
            <div className="panel form-grid no-print">
              <label className="span-2">
                Article
                <ProductPicker value={product} onChange={setProduct} autoFocus />
              </label>
              <label>
                Quantité
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addLine();
                    }
                  }}
                />
              </label>
              <div className="row">
                <button type="button" className="btn" onClick={addLine}>
                  Ajouter la ligne
                </button>
              </div>
            </div>
          )}
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Article</th>
                  <th>Emplacement</th>
                  <th>Stock</th>
                  <th>Quantité</th>
                  {editable && <th className="no-print"></th>}
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr>
                    <td colSpan={editable ? 6 : 5}>Aucune ligne.</td>
                  </tr>
                )}
                {lines.map((line) => (
                  <tr key={line.productId}>
                    <td>{line.reference}</td>
                    <td>{line.name}</td>
                    <td>{line.location || "—"}</td>
                    <td>{formatQty(line.currentQty, line.unit)}</td>
                    <td>
                      {editable ? (
                        <input
                          className="count-input"
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.quantity}
                          onChange={(e) =>
                            setLines((current) =>
                              current.map((item) =>
                                item.productId === line.productId
                                  ? { ...item, quantity: e.target.value }
                                  : item
                              )
                            )
                          }
                        />
                      ) : (
                        formatQty(line.quantity, line.unit)
                      )}
                    </td>
                    {editable && (
                      <td className="no-print">
                        <button
                          type="button"
                          className="btn"
                          onClick={() =>
                            setLines((current) =>
                              current.filter((item) => item.productId !== line.productId)
                            )
                          }
                        >
                          Retirer
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editable && (
            <div className="actions no-print">
              <button type="button" className="btn" disabled={busy} onClick={save}>
                Enregistrer le brouillon
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={validate}>
                Valider et mettre à jour le stock
              </button>
              <button type="button" className="btn danger" disabled={busy} onClick={cancel}>
                Annuler
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
