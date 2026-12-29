import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";
import ProductPicker from "../components/ProductPicker.jsx";
import ReasonChips from "../components/ReasonChips.jsx";

export default function MovementsPage({ auth }) {
  const [params] = useSearchParams();
  const [mode, setMode] = useState("simple");
  const [product, setProduct] = useState(null);
  const [form, setForm] = useState({
    type: params.get("type") === "sortie" ? "sortie" : "entree",
    quantity: "",
    reason: "",
  });
  const [lines, setLines] = useState([]);
  const [lineQty, setLineQty] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const articleId = params.get("article");
    if (!articleId) return;
    api(`/api/products/${articleId}`)
      .then(setProduct)
      .catch((err) => setError(err.message));
  }, [params]);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function addLine() {
    setError("");
    if (!product) {
      setError("Choisissez un article.");
      return;
    }
    const quantity = Number(lineQty);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setError("Indiquez une quantité positive.");
      return;
    }
    if (lines.some((line) => line.product.id === product.id)) {
      setError("Cet article est déjà dans le bon.");
      return;
    }
    setLines((current) => [...current, { product, quantity }]);
    setProduct(null);
    setLineQty("");
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      if (mode === "groupe") {
        if (!["entree", "sortie"].includes(form.type)) {
          setError("Le mouvement groupé accepte une entrée ou une sortie.");
          return;
        }
        if (!lines.length) {
          setError("Ajoutez au moins un article.");
          return;
        }
        const result = await api("/api/movements/batch", {
          method: "POST",
          body: {
            type: form.type,
            reason: form.reason,
            lines: lines.map((line) => ({
              productId: line.product.id,
              quantity: line.quantity,
            })),
          },
        });
        setSuccess(`${result.movements.length} mouvement${result.movements.length > 1 ? "s" : ""} enregistré${result.movements.length > 1 ? "s" : ""}.`);
        setLines([]);
        setForm((current) => ({ ...current, reason: "" }));
        return;
      }

      if (!product) {
        setError("Choisissez un article.");
        return;
      }
      const result = await api("/api/movements", {
        method: "POST",
        body: {
          productId: product.id,
          type: form.type,
          quantity: Number(form.quantity),
          reason: form.reason,
        },
      });
      setSuccess(
        `Mouvement enregistré. Nouveau stock : ${formatQty(result.quantityAfter, product.unit)}.`
      );
      setForm((current) => ({ ...current, quantity: "", reason: "" }));
      setProduct(await api(`/api/products/${product.id}`));
    } catch (err) {
      setError(err.message);
    }
  }

  if (!auth.canMove) {
    return (
      <section>
        <header className="page-head">
          <h1>Mouvements</h1>
        </header>
        <p className="muted">Votre rôle permet uniquement de consulter le stock.</p>
      </section>
    );
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Mouvements de stock</h1>
        </div>
        <div className="actions">
          <button
            type="button"
            className={`btn ${mode === "simple" ? "primary" : ""}`}
            onClick={() => setMode("simple")}
          >
            Un article
          </button>
          <button
            type="button"
            className={`btn ${mode === "groupe" ? "primary" : ""}`}
            onClick={() => {
              setMode("groupe");
              if (form.type === "ajustement") update("type", "entree");
            }}
          >
            Plusieurs articles
          </button>
        </div>
      </header>
      <Banner error={error} success={success} />
      <form className="panel form-grid" onSubmit={submit}>
        <label>
          Type
          <select value={form.type} onChange={(e) => update("type", e.target.value)}>
            <option value="entree">Entrée</option>
            <option value="sortie">Sortie</option>
            {mode === "simple" && <option value="ajustement">Ajustement (nouvelle quantité)</option>}
          </select>
        </label>
        <label>
          Motif
          <input value={form.reason} onChange={(e) => update("reason", e.target.value)} />
        </label>
        <div className="span-2">
          <ReasonChips value={form.reason} onChange={(reason) => update("reason", reason)} />
        </div>
        <label className="span-2">
          Article
          <ProductPicker value={product} onChange={setProduct} autoFocus />
        </label>
        {mode === "simple" ? (
          <label>
            {form.type === "ajustement" ? "Nouvelle quantité" : "Quantité"}
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.quantity}
              onChange={(e) => update("quantity", e.target.value)}
            />
          </label>
        ) : (
          <>
            <label>
              Quantité
              <input
                type="number"
                min="0"
                step="0.01"
                value={lineQty}
                onChange={(e) => setLineQty(e.target.value)}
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
          </>
        )}
        {product && mode === "simple" && (
          <p className="muted">
            Stock actuel : {formatQty(product.quantity, product.unit)}. Une sortie supérieure
            au disponible sera refusée.
          </p>
        )}
        {mode === "groupe" && (
          <div className="span-2">
            <table>
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Article</th>
                  <th>Quantité</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr>
                    <td colSpan="4">Aucune ligne pour le moment.</td>
                  </tr>
                )}
                {lines.map((line) => (
                  <tr key={line.product.id}>
                    <td>{line.product.reference}</td>
                    <td>{line.product.name}</td>
                    <td>{formatQty(line.quantity, line.product.unit)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          setLines((current) =>
                            current.filter((item) => item.product.id !== line.product.id)
                          )
                        }
                      >
                        Retirer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <button className="btn primary">
          {mode === "groupe" ? "Enregistrer le bon" : "Enregistrer"}
        </button>
      </form>
    </section>
  );
}
