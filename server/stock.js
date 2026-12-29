const { httpError } = require("./http");

function applyMovement(db, { productId, type, quantity, reason, userId }) {
  const run = db.transaction(() => {
    const product = db.prepare("SELECT * FROM products WHERE id = ?").get(productId);
    if (!product) {
      throw httpError(404, "Article introuvable.");
    }

    const before = Number(product.quantity);
    let after = before;
    let storedQuantity = quantity;

    if (type === "entree") {
      if (quantity <= 0) {
        throw httpError(400, "La quantité d'entrée doit être positive.");
      }
      after = before + quantity;
    } else if (type === "sortie") {
      if (quantity <= 0) {
        throw httpError(400, "La quantité de sortie doit être positive.");
      }
      after = before - quantity;
      if (after < 0) {
        throw httpError(
          409,
          `Stock insuffisant pour « ${product.name} ». Disponible : ${before} ${product.unit}.`
        );
      }
    } else if (type === "ajustement") {
      if (quantity < 0) {
        throw httpError(400, "La quantité ajustée ne peut pas être négative.");
      }
      after = quantity;
      storedQuantity = after - before;
    } else {
      throw httpError(400, "Type de mouvement invalide.");
    }

    db.prepare(
      "UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(after, productId);

    const result = db
      .prepare(
        `INSERT INTO stock_movements
          (product_id, type, quantity, quantity_before, quantity_after, reason, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(productId, type, storedQuantity, before, after, reason || null, userId);

    return {
      id: result.lastInsertRowid,
      productId,
      type,
      quantity: storedQuantity,
      quantityBefore: before,
      quantityAfter: after,
      reason: reason || "",
    };
  });

  return run();
}

module.exports = { applyMovement };
