import { NavLink, useNavigate } from "react-router-dom";
import { ROLE_LABELS } from "../api.js";

const LINKS = [
  { to: "/", label: "Tableau de bord" },
  { to: "/stock", label: "Stock actuel" },
  { to: "/articles", label: "Articles" },
  { to: "/categories", label: "Catégories" },
  { to: "/mouvements", label: "Mouvements" },
  { to: "/bons", label: "Bons" },
  { to: "/inventaires", label: "Inventaires" },
  { to: "/historique", label: "Historique" },
  { to: "/alertes", label: "Alertes" },
  { to: "/donnees", label: "Import / Export" },
];

export default function Layout({ auth, children }) {
  const navigate = useNavigate();

  return (
    <div className="shell">
      <div className="menubar">
        <button type="button" onClick={() => navigate("/")}>
          Fichier
        </button>
        <button type="button" onClick={() => navigate("/stock")}>
          Stock
        </button>
        <button type="button" onClick={() => navigate("/articles")}>
          Catalogue
        </button>
        <button type="button" onClick={() => navigate("/mouvements")}>
          Mouvements
        </button>
        <button type="button" onClick={() => navigate("/bons")}>
          Bons
        </button>
        <button type="button" onClick={() => navigate("/inventaires")}>
          Inventaire
        </button>
        {auth.isAdmin && (
          <button type="button" onClick={() => navigate("/parametres")}>
            Outils
          </button>
        )}
      </div>
      <div className="workspace">
        <aside className="sidebar">
          <div className="brand">
            <strong>{auth.organizationName}</strong>
            <small>Simple-stock</small>
          </div>
          <nav>
            {LINKS.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.to === "/"}>
                {link.to === "/" && auth.user.role === "magasinier" ? "Accueil magasin" : link.label}
              </NavLink>
            ))}
            {auth.isAdmin && (
              <>
                <NavLink to="/utilisateurs">Utilisateurs</NavLink>
                <NavLink to="/journal">Journal</NavLink>
                <NavLink to="/parametres">Paramètres</NavLink>
              </>
            )}
          </nav>
          <div className="sidebar-foot">
            <div>
              <strong>{auth.user.displayName}</strong>
              <small>{ROLE_LABELS[auth.user.role]}</small>
            </div>
            <button className="btn" onClick={auth.logout}>
              Déconnexion
            </button>
          </div>
        </aside>
        <main className="content">{children}</main>
      </div>
      <div className="statusbar">
        <span>
          {auth.organizationName} — {auth.currency === "MGA" ? "Ariary" : auth.currency}
        </span>
        <span>
          {auth.user.displayName} — {ROLE_LABELS[auth.user.role]}
        </span>
      </div>
    </div>
  );
}
