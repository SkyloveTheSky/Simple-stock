const { hashPassword } = require("./auth");
const { applyMovement } = require("./stock");
const { writeAudit } = require("./db");

function seedDemoData(db, actorId) {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
  if (existing > 0) {
    const error = new Error("Le catalogue contient déjà des articles.");
    error.status = 409;
    throw error;
  }

  const insertCategory = db.prepare("INSERT INTO categories (name) VALUES (?)");
  const insertProduct = db.prepare(
    `INSERT INTO products (reference, name, category_id, unit, unit_price, alert_threshold, quantity)
     VALUES (?, ?, ?, ?, ?, ?, 0)`
  );

  const seed = db.transaction(() => {
    const fournitures = insertCategory.run("Fournitures").lastInsertRowid;
    const entretien = insertCategory.run("Entretien").lastInsertRowid;
    const emballage = insertCategory.run("Emballage").lastInsertRowid;

    const products = [
      ["REF-001", "Ramette papier A4", fournitures, "ramette", 18000, 5],
      ["REF-002", "Stylo bille bleu", fournitures, "boîte", 8500, 3],
      ["REF-003", "Carton 40x30", emballage, "unité", 2500, 20],
      ["REF-004", "Ruban adhésif", emballage, "rouleau", 4000, 8],
      ["REF-005", "Produit nettoyant", entretien, "litre", 12000, 4],
      ["REF-006", "Gants de protection", entretien, "paire", 3500, 10],
    ];

    const ids = products.map((row) => insertProduct.run(...row).lastInsertRowid);

    applyMovement(db, {
      productId: ids[0],
      type: "entree",
      quantity: 12,
      reason: "Stock initial de démonstration",
      userId: actorId,
    });
    applyMovement(db, {
      productId: ids[1],
      type: "entree",
      quantity: 2,
      reason: "Stock initial de démonstration",
      userId: actorId,
    });
    applyMovement(db, {
      productId: ids[2],
      type: "entree",
      quantity: 40,
      reason: "Stock initial de démonstration",
      userId: actorId,
    });
    applyMovement(db, {
      productId: ids[3],
      type: "entree",
      quantity: 6,
      reason: "Stock initial de démonstration",
      userId: actorId,
    });
    applyMovement(db, {
      productId: ids[4],
      type: "entree",
      quantity: 9,
      reason: "Stock initial de démonstration",
      userId: actorId,
    });
    applyMovement(db, {
      productId: ids[5],
      type: "entree",
      quantity: 0 + 15,
      reason: "Stock initial de démonstration",
      userId: actorId,
    });
    applyMovement(db, {
      productId: ids[2],
      type: "sortie",
      quantity: 8,
      reason: "Préparation commande démo",
      userId: actorId,
    });

    const magasinier = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get("magasinier");
    if (!magasinier) {
      db.prepare(
        `INSERT INTO users (username, display_name, password_hash, role, active)
         VALUES (?, ?, ?, ?, 1)`
      ).run("magasinier", "Alex Magasin", hashPassword("magasinier"), "magasinier");
    }

    const lecteur = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get("consultation");
    if (!lecteur) {
      db.prepare(
        `INSERT INTO users (username, display_name, password_hash, role, active)
         VALUES (?, ?, ?, ?, 1)`
      ).run(
        "consultation",
        "Camille Lecture",
        hashPassword("consultation"),
        "consultation"
      );
    }

    writeAudit(db, actorId, "demo", { message: "Jeu de données de démonstration chargé" });
  });

  seed();
}

module.exports = { seedDemoData };
