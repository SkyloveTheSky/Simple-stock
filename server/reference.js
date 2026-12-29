const { httpError } = require("./http");

function categoryPrefix(name) {
  const letters = String(name || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 3);
  if (!letters) {
    throw httpError(400, "La catégorie ne permet pas de générer une référence.");
  }
  return letters.padEnd(3, "X");
}

function nextReference(db, categoryId) {
  if (!categoryId) {
    throw httpError(400, "Choisissez une catégorie ou saisissez une référence.");
  }
  const category = db.prepare("SELECT id, name FROM categories WHERE id = ?").get(categoryId);
  if (!category) throw httpError(400, "Catégorie introuvable.");

  const prefix = categoryPrefix(category.name);
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, "i");
  const rows = db
    .prepare("SELECT reference FROM products WHERE reference LIKE ? COLLATE NOCASE")
    .all(`${prefix}-%`);

  let max = 0;
  for (const row of rows) {
    const match = String(row.reference).match(pattern);
    if (match) max = Math.max(max, Number(match[1]));
  }

  let next = max + 1;
  let reference = `${prefix}-${String(next).padStart(3, "0")}`;
  const exists = db.prepare("SELECT id FROM products WHERE reference = ? COLLATE NOCASE");
  while (exists.get(reference)) {
    next += 1;
    reference = `${prefix}-${String(next).padStart(3, "0")}`;
  }
  return reference;
}

function resolveReference(db, { reference, categoryId }) {
  const manual = String(reference ?? "").trim();
  if (manual) return manual;
  return nextReference(db, categoryId);
}

module.exports = {
  categoryPrefix,
  nextReference,
  resolveReference,
};
