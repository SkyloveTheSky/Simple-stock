const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { startServer } = require("../server/app");

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "stock-test-"));
const dbPath = path.join(dataDir, "stock.db");
let server;
let app;
let db;
let base;
let adminToken;
let magasinierToken;
let consultationToken;
let productId;

async function request(pathname, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

describe("gestion de stock", () => {
  before(async () => {
    const started = await startServer({
      dbPath,
      dataDir,
      port: 0,
      host: "127.0.0.1",
    });
    server = started.server;
    app = started.app;
    db = started.db;
    const address = server.address();
    base = `http://127.0.0.1:${address.port}`;

    const health = await request("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.needsAdmin, true);

    const setup = await request("/api/setup/admin", {
      method: "POST",
      body: {
        username: "admin",
        displayName: "Admin Test",
        password: "secret1",
        organizationName: "Atelier Test",
      },
    });
    assert.equal(setup.status, 201);
    adminToken = setup.data.token;

    const afterSetup = await request("/api/health");
    assert.equal(afterSetup.data.needsAdmin, false);

    const mag = await request("/api/users", {
      method: "POST",
      token: adminToken,
      body: {
        username: "mag",
        displayName: "Magasin",
        password: "secret1",
        role: "magasinier",
      },
    });
    assert.equal(mag.status, 201);

    const consult = await request("/api/users", {
      method: "POST",
      token: adminToken,
      body: {
        username: "lecture",
        displayName: "Lecture",
        password: "secret1",
        role: "consultation",
      },
    });
    assert.equal(consult.status, 201);

    magasinierToken = (
      await request("/api/auth/login", {
        method: "POST",
        body: { username: "mag", password: "secret1" },
      })
    ).data.token;
    consultationToken = (
      await request("/api/auth/login", {
        method: "POST",
        body: { username: "lecture", password: "secret1" },
      })
    ).data.token;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    try {
      (app.locals.db || db).close();
    } catch {
      /* déjà fermée */
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("refuse la création d'article pour un magasinier", async () => {
    const result = await request("/api/products", {
      method: "POST",
      token: magasinierToken,
      body: {
        reference: "A-1",
        name: "Article test",
        unit: "unité",
        alertThreshold: 2,
      },
    });
    assert.equal(result.status, 403);
  });

  it("génère une référence automatique à partir de la catégorie", async () => {
    const category = await request("/api/categories", {
      method: "POST",
      token: adminToken,
      body: { name: "Alimentaire" },
    });
    assert.equal(category.status, 201);

    const preview = await request(
      `/api/products/next-reference?categoryId=${category.data.id}`,
      { token: adminToken }
    );
    assert.equal(preview.status, 200);
    assert.equal(preview.data.reference, "ALI-001");

    const first = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Riz",
        categoryId: category.data.id,
        unit: "kg",
        alertThreshold: 1,
      },
    });
    assert.equal(first.status, 201);
    assert.equal(first.data.reference, "ALI-001");

    const second = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        reference: "",
        name: "Pâtes",
        categoryId: category.data.id,
        unit: "kg",
        alertThreshold: 1,
      },
    });
    assert.equal(second.status, 201);
    assert.equal(second.data.reference, "ALI-002");

    const manual = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        reference: "RIZ-BIO",
        name: "Riz bio",
        categoryId: category.data.id,
        unit: "kg",
        alertThreshold: 1,
      },
    });
    assert.equal(manual.status, 201);
    assert.equal(manual.data.reference, "RIZ-BIO");

    const missing = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Sans catégorie",
        unit: "unité",
        alertThreshold: 0,
      },
    });
    assert.equal(missing.status, 400);

    for (const id of [first.data.id, second.data.id, manual.data.id]) {
      const removed = await request(`/api/products/${id}`, {
        method: "DELETE",
        token: adminToken,
      });
      assert.equal(removed.status, 200);
    }
  });

  it("permet à l'admin de créer catégorie et article", async () => {
    const category = await request("/api/categories", {
      method: "POST",
      token: adminToken,
      body: { name: "Pièces" },
    });
    assert.equal(category.status, 201);

    const product = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        reference: "A-1",
        name: "Article test",
        categoryId: category.data.id,
        unit: "unité",
        unitPrice: 1500,
        alertThreshold: 2,
      },
    });
    assert.equal(product.status, 201);
    productId = product.data.id;
    assert.equal(product.data.quantity, 0);
    assert.equal(product.data.unitPrice, 1500);
  });

  it("utilise l'ariary par défaut et permet de changer la devise", async () => {
    const settings = await request("/api/settings", { token: adminToken });
    assert.equal(settings.status, 200);
    assert.equal(settings.data.currency, "MGA");

    const updated = await request("/api/settings", {
      method: "PATCH",
      token: adminToken,
      body: { currency: "EUR" },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.currency, "EUR");

    const invalid = await request("/api/settings", {
      method: "PATCH",
      token: adminToken,
      body: { currency: "XXX" },
    });
    assert.equal(invalid.status, 400);

    const restored = await request("/api/settings", {
      method: "PATCH",
      token: adminToken,
      body: { currency: "MGA" },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.currency, "MGA");
  });

  it("fournit les graphiques du tableau de bord", async () => {
    const dashboard = await request("/api/dashboard", { token: adminToken });
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.data.valueByCategory.length, 1);
    assert.equal(dashboard.data.valueByCategory[0].name, "Pièces");
    assert.equal(dashboard.data.valueByCategory[0].value, 0);
    assert.equal(dashboard.data.movements30Days.length, 30);
    assert.equal(dashboard.data.stockStatus.ok, 0);
    assert.equal(dashboard.data.stockStatus.rupture, 1);
    const dates = dashboard.data.recentMovements.map((item) => item.createdAt);
    assert.deepEqual(dates, [...dates].sort().reverse());
  });

  it("enregistre une entrée puis refuse une sortie trop grande", async () => {
    const entree = await request("/api/movements", {
      method: "POST",
      token: magasinierToken,
      body: { productId, type: "entree", quantity: 5, reason: "réception" },
    });
    assert.equal(entree.status, 201);
    assert.equal(entree.data.quantityAfter, 5);

    const sortie = await request("/api/movements", {
      method: "POST",
      token: magasinierToken,
      body: { productId, type: "sortie", quantity: 9, reason: "trop" },
    });
    assert.equal(sortie.status, 409);

    const stock = await request("/api/stock", { token: consultationToken });
    assert.equal(stock.status, 200);
    assert.equal(stock.data[0].quantity, 5);
  });

  it("empêche la consultation de saisir un mouvement", async () => {
    const result = await request("/api/movements", {
      method: "POST",
      token: consultationToken,
      body: { productId, type: "entree", quantity: 1 },
    });
    assert.equal(result.status, 403);
  });

  it("sert le même stock à deux sessions clientes", async () => {
    const [first, second] = await Promise.all([
      request("/api/stock", { token: magasinierToken }),
      request("/api/stock", { token: consultationToken }),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.data[0].quantity, second.data[0].quantity);
  });

  it("signale l'article sous le seuil après une sortie", async () => {
    const sortie = await request("/api/movements", {
      method: "POST",
      token: magasinierToken,
      body: { productId, type: "sortie", quantity: 4, reason: "consommation" },
    });
    assert.equal(sortie.status, 201);
    assert.equal(sortie.data.quantityAfter, 1);

    const alerts = await request("/api/alerts", { token: adminToken });
    assert.equal(alerts.status, 200);
    assert.equal(alerts.data.length, 1);
  });

  it("refuse l'ouverture d'inventaire pour la consultation", async () => {
    const result = await request("/api/inventories", {
      method: "POST",
      token: consultationToken,
      body: { name: "Inventaire lecture" },
    });
    assert.equal(result.status, 403);
  });

  it("ouvre un inventaire, enregistre les comptages et applique les écarts", async () => {
    const created = await request("/api/inventories", {
      method: "POST",
      token: magasinierToken,
      body: { name: "Inventaire de contrôle" },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.status, "en_cours");
    assert.equal(created.data.lineCount, 1);
    assert.equal(created.data.lines[0].theoreticalQty, 1);

    const second = await request("/api/inventories", {
      method: "POST",
      token: adminToken,
      body: { name: "Deuxième inventaire" },
    });
    assert.equal(second.status, 409);

    const incomplete = await request(`/api/inventories/${created.data.id}/validate`, {
      method: "POST",
      token: magasinierToken,
    });
    assert.equal(incomplete.status, 409);

    const saved = await request(`/api/inventories/${created.data.id}/lines`, {
      method: "PATCH",
      token: magasinierToken,
      body: {
        lines: [{ productId, countedQty: 4, note: "compté en rayon" }],
      },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.lines[0].countedQty, 4);
    assert.equal(saved.data.lines[0].variance, 3);

    const validated = await request(`/api/inventories/${created.data.id}/validate`, {
      method: "POST",
      token: magasinierToken,
    });
    assert.equal(validated.status, 200);
    assert.equal(validated.data.status, "valide");

    const stock = await request("/api/stock", { token: consultationToken });
    assert.equal(stock.data[0].quantity, 4);

    const locked = await request(`/api/inventories/${created.data.id}/lines`, {
      method: "PATCH",
      token: magasinierToken,
      body: { lines: [{ productId, countedQty: 1 }] },
    });
    assert.equal(locked.status, 409);
  });

  it("annule un inventaire sans modifier le stock", async () => {
    const created = await request("/api/inventories", {
      method: "POST",
      token: adminToken,
      body: { name: "Inventaire annulé" },
    });
    assert.equal(created.status, 201);

    const cancelled = await request(`/api/inventories/${created.data.id}/cancel`, {
      method: "POST",
      token: adminToken,
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.status, "annule");

    const stock = await request("/api/stock", { token: adminToken });
    assert.equal(stock.data[0].quantity, 4);
  });

  it("reste utilisable après une restauration de sauvegarde", async () => {
    const backupResponse = await fetch(`${base}/api/backup`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(backupResponse.status, 200);
    const backup = Buffer.from(await backupResponse.arrayBuffer());

    const restore = await fetch(`${base}/api/restore`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/octet-stream",
      },
      body: backup,
    });
    assert.equal(restore.status, 200);

    const stale = await request("/api/stock", { token: adminToken });
    assert.equal(stale.status, 401);

    const login = await request("/api/auth/login", {
      method: "POST",
      body: { username: "admin", password: "secret1" },
    });
    assert.equal(login.status, 200);
    adminToken = login.data.token;

    const stock = await request("/api/stock", { token: adminToken });
    assert.equal(stock.status, 200);
    assert.equal(stock.data[0].quantity, 4);
  });

  it("exporte et importe les articles en CSV et Excel", async () => {
    const csvExport = await fetch(`${base}/api/export?dataset=articles&format=csv`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(csvExport.status, 200);
    const csvText = await csvExport.text();
    assert.match(csvText, /Référence/);
    assert.match(csvText, /Article test/);

    const imported = await request("/api/import", {
      method: "POST",
      token: adminToken,
      body: {
        dataset: "articles",
        format: "csv",
        contentBase64: Buffer.from(
          "Référence;Nom;Catégorie;Unité;Prix unitaire;Seuil;Quantité\r\nIMP-001;Article importé;Pièces;unité;1500;2;7\r\n",
          "utf8"
        ).toString("base64"),
      },
    });
    assert.equal(imported.status, 200);
    assert.equal(imported.data.created, 1);

    const products = await request("/api/products?q=IMP-001", { token: adminToken });
    assert.equal(products.data[0].name, "Article importé");
    assert.equal(products.data[0].quantity, 7);
    assert.equal(products.data[0].unitPrice, 1500);

    const xlsxExport = await fetch(`${base}/api/export?dataset=articles&format=xlsx`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(xlsxExport.status, 200);
    const xlsxBuffer = Buffer.from(await xlsxExport.arrayBuffer());
    assert.ok(xlsxBuffer.length > 100);

    const allExport = await fetch(`${base}/api/export?dataset=tout&format=xlsx`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(allExport.status, 200);

    const consultLogin = await request("/api/auth/login", {
      method: "POST",
      body: { username: "lecture", password: "secret1" },
    });
    const denied = await request("/api/import", {
      method: "POST",
      token: consultLogin.data.token,
      body: {
        dataset: "articles",
        format: "csv",
        contentBase64: Buffer.from("Référence;Nom\r\nX;Y\r\n", "utf8").toString("base64"),
      },
    });
    assert.equal(denied.status, 403);

    const badFormat = await request("/api/import", {
      method: "POST",
      token: adminToken,
      body: {
        dataset: "articles",
        format: "sheets",
        contentBase64: Buffer.from("Référence;Nom\r\nX;Y\r\n", "utf8").toString("base64"),
      },
    });
    assert.equal(badFormat.status, 400);
  });

  it("gère l'emplacement, le code-barres, les mouvements groupés et les bons", async () => {
    magasinierToken = (
      await request("/api/auth/login", {
        method: "POST",
        body: { username: "mag", password: "secret1" },
      })
    ).data.token;
    consultationToken = (
      await request("/api/auth/login", {
        method: "POST",
        body: { username: "lecture", password: "secret1" },
      })
    ).data.token;

    const located = await request(`/api/products/${productId}`, {
      method: "PATCH",
      token: adminToken,
      body: {
        reference: "A-1",
        name: "Article test",
        categoryId: (await request("/api/products/" + productId, { token: adminToken })).data
          .categoryId,
        unit: "unité",
        unitPrice: 1500,
        alertThreshold: 2,
        location: "A-01-03",
        barcode: "3012345678901",
      },
    });
    assert.equal(located.status, 200);
    assert.equal(located.data.location, "A-01-03");
    assert.equal(located.data.barcode, "3012345678901");

    const lookup = await request("/api/products/lookup?code=3012345678901", {
      token: magasinierToken,
    });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.data.id, productId);

    const warehouse = await request(`/api/products/${productId}/warehouse`, {
      method: "PATCH",
      token: magasinierToken,
      body: { location: "B-02-01", barcode: "3012345678901" },
    });
    assert.equal(warehouse.status, 200);
    assert.equal(warehouse.data.location, "B-02-01");

    const locations = await request("/api/locations", { token: magasinierToken });
    assert.equal(locations.status, 200);
    assert.ok(locations.data.includes("B-02-01"));

    const second = await request("/api/products", {
      method: "POST",
      token: adminToken,
      body: {
        reference: "A-2",
        name: "Article groupé",
        unit: "unité",
        alertThreshold: 1,
        location: "B-02-01",
      },
    });
    assert.equal(second.status, 201);

    const batchIn = await request("/api/movements/batch", {
      method: "POST",
      token: magasinierToken,
      body: {
        type: "entree",
        reason: "Livraison",
        lines: [
          { productId, quantity: 2 },
          { productId: second.data.id, quantity: 4 },
        ],
      },
    });
    assert.equal(batchIn.status, 201);
    assert.equal(batchIn.data.movements.length, 2);

    const afterBatch = await request(`/api/products/${productId}`, { token: adminToken });
    const qtyAfterBatch = afterBatch.data.quantity;

    const batchFail = await request("/api/movements/batch", {
      method: "POST",
      token: magasinierToken,
      body: {
        type: "sortie",
        reason: "Casse",
        lines: [
          { productId, quantity: 1 },
          { productId: second.data.id, quantity: 99 },
        ],
      },
    });
    assert.equal(batchFail.status, 409);
    const unchanged = await request(`/api/products/${productId}`, { token: adminToken });
    assert.equal(unchanged.data.quantity, qtyAfterBatch);

    const reception = await request("/api/documents", {
      method: "POST",
      token: magasinierToken,
      body: {
        type: "reception",
        supplierName: "Fournisseur Test",
        documentDate: "2026-12-29",
        lines: [{ productId, quantity: 3 }],
      },
    });
    assert.equal(reception.status, 201);
    assert.equal(reception.data.code.startsWith("REC-"), true);
    assert.equal(reception.data.status, "brouillon");

    const validatedReception = await request(`/api/documents/${reception.data.id}/validate`, {
      method: "POST",
      token: magasinierToken,
    });
    assert.equal(validatedReception.status, 200);
    assert.equal(validatedReception.data.status, "valide");
    const afterReception = await request(`/api/products/${productId}`, { token: adminToken });
    assert.equal(afterReception.data.quantity, qtyAfterBatch + 3);

    const preparation = await request("/api/documents", {
      method: "POST",
      token: magasinierToken,
      body: {
        type: "preparation",
        documentDate: "2026-12-29",
        lines: [{ productId: second.data.id, quantity: 1 }],
      },
    });
    assert.equal(preparation.status, 201);
    assert.equal(preparation.data.code.startsWith("PRE-"), true);
    const validatedPrep = await request(`/api/documents/${preparation.data.id}/validate`, {
      method: "POST",
      token: magasinierToken,
    });
    assert.equal(validatedPrep.status, 200);
    const afterPrep = await request(`/api/products/${second.data.id}`, { token: adminToken });
    assert.equal(afterPrep.data.quantity, 3);

    const denied = await request("/api/documents", {
      method: "POST",
      token: consultationToken,
      body: { type: "reception" },
    });
    assert.equal(denied.status, 403);

    const suppliers = await request("/api/suppliers", { token: magasinierToken });
    assert.equal(suppliers.status, 200);
    assert.equal(suppliers.data[0].name, "Fournisseur Test");
  });
});
