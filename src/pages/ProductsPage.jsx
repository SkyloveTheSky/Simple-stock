import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatMoney, formatQty } from "../api.js";
import Banner from "../components/Banner.jsx";

const EMPTY = {
  reference: "",
  name: "",
  categoryId: "",
  unit: "unité",
  unitPrice: 0,
  alertThreshold: 0,
  location: "",
  barcode: "",
};

export default function ProductsPage({ auth }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [suggestedReference, setSuggestedReference] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (categoryId) params.set("categoryId", categoryId);
    const [products, cats] = await Promise.all([
      api(`/api/products?${params.toString()}`),
      api("/api/categories"),
    ]);
    setItems(products);
    setCategories(cats);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!auth.isAdmin || editingId || !form.categoryId || form.reference.trim()) {
      setSuggestedReference("");
      return undefined;
    }
    let cancelled = false;
    api(`/api/products/next-reference?categoryId=${form.categoryId}`)
      .then((data) => {
        if (!cancelled) setSuggestedReference(data.reference || "");
      })
      .catch(() => {
        if (!cancelled) setSuggestedReference("");
      });
    return () => {
      cancelled = true;
    };
  }, [auth.isAdmin, editingId, form.categoryId, form.reference]);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const payload = {
      ...form,
      categoryId: form.categoryId || null,
      unitPrice: Number(form.unitPrice),
      alertThreshold: Number(form.alertThreshold),
    };
    try {
      if (editingId) {
        await api(`/api/products/${editingId}`, { method: "PATCH", body: payload });
        setSuccess("Article mis à jour.");
      } else {
        const created = await api("/api/products", { method: "POST", body: payload });
        setSuccess(`Article créé avec la référence ${created.reference}.`);
      }
      setForm(EMPTY);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(item) {
    if (!confirm(`Supprimer l’article « ${item.name} » ?`)) return;
    try {
      await api(`/api/products/${item.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Articles</h1>
        </div>
      </header>
      <Banner error={error} success={success} />
      <form
        className="panel inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          load().catch((err) => setError(err.message));
        }}
      >
        <label>
          Recherche
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Référence, nom, code-barres ou emplacement" />
        </label>
        <label>
          Catégorie
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Toutes</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn">Filtrer</button>
      </form>

      {auth.isAdmin && (
        <form className="panel form-grid" onSubmit={submit}>
          <label>
            Référence
            <input
              value={form.reference}
              onChange={(e) => update("reference", e.target.value)}
              placeholder={
                editingId
                  ? ""
                  : suggestedReference || "Vide = automatique selon la catégorie"
              }
            />
          </label>
          <label>
            Nom
            <input value={form.name} onChange={(e) => update("name", e.target.value)} />
          </label>
          <label>
            Catégorie
            <select value={form.categoryId} onChange={(e) => update("categoryId", e.target.value)}>
              <option value="">Sans catégorie</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Unité
            <input value={form.unit} onChange={(e) => update("unit", e.target.value)} />
          </label>
          <label>
            Prix unitaire
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.unitPrice}
              onChange={(e) => update("unitPrice", e.target.value)}
            />
          </label>
          <label>
            Seuil d’alerte
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.alertThreshold}
              onChange={(e) => update("alertThreshold", e.target.value)}
            />
          </label>
          <label>
            Emplacement
            <input
              value={form.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder="Allée, étagère, casier"
            />
          </label>
          <label>
            Code-barres
            <input
              value={form.barcode}
              onChange={(e) => update("barcode", e.target.value)}
            />
          </label>
          {!editingId && (
            <p className="muted">
              Laissez la référence vide pour la générer à partir de la catégorie
              {suggestedReference ? ` (${suggestedReference})` : ""}. Saisissez-la pour la choisir
              vous-même.
            </p>
          )}
          <div className="row">
            <button className="btn primary">{editingId ? "Enregistrer" : "Créer l’article"}</button>
            {editingId && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEditingId(null);
                  setForm(EMPTY);
                }}
              >
                Annuler
              </button>
            )}
          </div>
        </form>
      )}

      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Référence</th>
              <th>Nom</th>
              <th>Catégorie</th>
              <th>Emplacement</th>
              <th>Stock</th>
              <th>Prix unitaire</th>
              {auth.isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={auth.isAdmin ? 7 : 6}>Aucun article.</td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id}>
                <td>{item.reference}</td>
                <td>
                  <Link to={`/articles/${item.id}`}>{item.name}</Link>
                </td>
                <td>{item.categoryName || "—"}</td>
                <td>{item.location || "—"}</td>
                <td>{formatQty(item.quantity, item.unit)}</td>
                <td>{formatMoney(item.unitPrice, auth.currency)}</td>
                {auth.isAdmin && (
                  <td className="actions">
                    <button
                      className="btn"
                      onClick={() => {
                        setEditingId(item.id);
                        setForm({
                          reference: item.reference,
                          name: item.name,
                          categoryId: item.categoryId || "",
                          unit: item.unit,
                          unitPrice: item.unitPrice,
                          alertThreshold: item.alertThreshold,
                          location: item.location || "",
                          barcode: item.barcode || "",
                        });
                      }}
                    >
                      Modifier
                    </button>
                    <button className="btn danger" onClick={() => remove(item)}>
                      Supprimer
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
