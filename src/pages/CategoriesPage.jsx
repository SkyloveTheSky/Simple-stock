import { useEffect, useState } from "react";
import { api } from "../api.js";
import Banner from "../components/Banner.jsx";

export default function CategoriesPage({ auth }) {
  const [items, setItems] = useState([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setItems(await api("/api/categories"));
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      if (editing) {
        await api(`/api/categories/${editing.id}`, { method: "PATCH", body: { name } });
        setSuccess("Catégorie mise à jour.");
      } else {
        await api("/api/categories", { method: "POST", body: { name } });
        setSuccess("Catégorie créée.");
      }
      setName("");
      setEditing(null);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(item) {
    if (!confirm(`Supprimer la catégorie « ${item.name} » ?`)) return;
    setError("");
    try {
      await api(`/api/categories/${item.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <header className="page-head">
        <div>
          <h1>Catégories</h1>
        </div>
      </header>
      <Banner error={error} success={success} />
      {auth.isAdmin && (
        <form className="panel inline-form" onSubmit={submit}>
          <label>
            Nom
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="btn primary">{editing ? "Enregistrer" : "Ajouter"}</button>
          {editing && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setEditing(null);
                setName("");
              }}
            >
              Annuler
            </button>
          )}
        </form>
      )}
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Nom</th>
              <th>Articles</th>
              {auth.isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={auth.isAdmin ? 3 : 2}>Aucune catégorie.</td>
              </tr>
            )}
            {items.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>{item.productCount}</td>
                {auth.isAdmin && (
                  <td className="actions">
                    <button
                      className="btn"
                      onClick={() => {
                        setEditing(item);
                        setName(item.name);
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
