import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";

export default function MovementsPage({ auth }) {
  const [params] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({
    productId: params.get("article") || "",
    type: "entree",
    quantity: "",
    reason: "",
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    api("/api/products")
      .then(setProducts)
      .catch((err) => setError(err.message));
  }, []);

  const selected = products.find((item) => String(item.id) === String(form.productId));

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!form.productId) {
      setError("Choisissez un article.");
      return;
    }
    try {
      const result = await api("/api/movements", {
        method: "POST",
        body: {
          productId: Number(form.productId),
          type: form.type,
          quantity: Number(form.quantity),
          reason: form.reason,
        },
      });
      setSuccess(
        `Mouvement enregistré. Nouveau stock : ${formatQty(result.quantityAfter, selected?.unit)}.`
      );
      setForm((current) => ({ ...current, quantity: "", reason: "" }));
      setProducts(await api("/api/products"));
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
      </header>
      <Banner error={error} success={success} />
      <form className="panel form-grid" onSubmit={submit}>
        <label>
          Article
          <select value={form.productId} onChange={(e) => update("productId", e.target.value)}>
            <option value="">Choisir un article</option>
            {products.map((item) => (
              <option key={item.id} value={item.id}>
                {item.reference} — {item.name} ({formatQty(item.quantity, item.unit)})
              </option>
            ))}
          </select>
        </label>
        <label>
          Type
          <select value={form.type} onChange={(e) => update("type", e.target.value)}>
            <option value="entree">Entrée</option>
            <option value="sortie">Sortie</option>
            <option value="ajustement">Ajustement (nouvelle quantité)</option>
          </select>
        </label>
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
        <label>
          Motif
          <input value={form.reason} onChange={(e) => update("reason", e.target.value)} />
        </label>
        {selected && (
          <p className="muted">
            Stock actuel : {formatQty(selected.quantity, selected.unit)}. Une sortie supérieure
            au disponible sera refusée.
          </p>
        )}
        <button className="btn primary">Enregistrer</button>
      </form>
    </section>
  );
}
