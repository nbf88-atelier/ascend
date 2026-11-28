/* sw.js — ASCEND. Généré par build_sw.py : ne pas modifier à la main.
   Un seul ensemble versionné : code, bibliothèque et contrat ensemble, jamais mélangés.
   Chaque fichier est vérifié par son empreinte SHA-256 avant d'entrer dans le cache ;
   une seule empreinte fausse (fichier ancien servi par un cache) annule toute l'installation.
   Le service worker ne touche jamais aux données (IndexedDB). */
var VERSION = "3.4";
var NOM = "ascend-" + VERSION;
var FICHIERS = [
  {
    "chemin": "index.html",
    "sha": "63b07babaa861422f77f0ee3bcc9dfe29bb4796aeff6d81a23515128d6f442b9"
  },
  {
    "chemin": "app.js",
    "sha": "f7653f7a3523cf89c5859901ff4239e5199f70db64657045aebe9c3d7cf53a4b"
  },
  {
    "chemin": "style.css",
    "sha": "c5fc430c44337c0e92b7388db5cee2111161d12a846d92a7f5b4ab80f3321240"
  },
  {
    "chemin": "exercices.json",
    "sha": "9c5f5fe8056388d25c9125f2d9a1f3807378d44820c010ce4eab2e40a0455de2"
  },
  {
    "chemin": "manifest.webmanifest",
    "sha": "2765e3655edf212f8f60af9b84cf34795ea2f33397b73a04f9dc69e7464af690"
  },
  {
    "chemin": "contrat/bibliotheque.schema.json",
    "sha": "4b8707012da137a6767df3b40a9096c59992fbb09fd984576f5bf3c3dbff8184"
  },
  {
    "chemin": "contrat/profils.schema.json",
    "sha": "3f3b7ea01d00ae8328a4153bf7b6f395de866df1535a11bd422344e65f9dfc40"
  },
  {
    "chemin": "contrat/programme.schema.json",
    "sha": "bd7da6ff32287135c5134fb236d86bf3f07896e6020fcaf87f2ada8fb02c4e3b"
  },
  {
    "chemin": "contrat/bilan.schema.json",
    "sha": "9fba18d39c383ea13ba019e3a48d8b67b6a083f1c8256ddf6f300195f23f8491"
  },
  {
    "chemin": "contrat/sauvegarde.schema.json",
    "sha": "dd1b58a0709ae1a6fb27e7d75c2b5e7fbcf807cd8e873b6171b2b01d12abd5c0"
  },
  {
    "chemin": "contrat/tests.json",
    "sha": "dd479dd0f381a2cc0ca629a519cf2ed753f895287af3d855fb15c09663d958da"
  }
];

function hex(buf) {
  return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("");
}
function adresse(chemin) { return new URL(chemin, self.registration.scope).href; }

self.addEventListener("install", function (ev) {
  ev.waitUntil(Promise.all(FICHIERS.map(function (f) {
    return fetch(new Request(adresse(f.chemin), { cache: "reload" })).then(function (r) {
      if (!r.ok) throw new Error("Fichier absent : " + f.chemin);
      return r.clone().arrayBuffer().then(function (b) { return crypto.subtle.digest("SHA-256", b); }).then(function (h) {
        if (hex(h) !== f.sha) throw new Error("Version mélangée : " + f.chemin);
        return { f: f, r: r };
      });
    });
  })).then(function (verifies) {
    return caches.open(NOM).then(function (c) {
      return Promise.all(verifies.map(function (x) { return c.put(adresse(x.f.chemin), x.r); }));
    });
  }).catch(function (e) {
    return caches.delete(NOM).then(function () { throw e; }); // rien de partiel : l'ancienne version reste
  }));
});

self.addEventListener("activate", function (ev) {
  ev.waitUntil(caches.keys().then(function (noms) {
    return Promise.all(noms.filter(function (n) { return n.indexOf("ascend-") === 0 && n !== NOM; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

/* L'appli décide du moment : elle envoie « activer » quand elle est libre. */
self.addEventListener("message", function (ev) {
  if (ev.data && ev.data.type === "activer") self.skipWaiting();
});

self.addEventListener("fetch", function (ev) {
  var req = ev.request;
  if (req.method !== "GET") return;
  var u = new URL(req.url), portee = self.registration.scope;
  if (u.href.indexOf(portee) !== 0) return;
  var rel = u.href.slice(portee.length).split("?")[0].split("#")[0];
  if (rel === "") rel = "index.html";
  var connu = FICHIERS.some(function (f) { return f.chemin === rel; });
  if (!connu) return; // icônes, images : réseau ordinaire
  ev.respondWith(caches.open(NOM).then(function (c) {
    return c.match(adresse(rel)).then(function (r) { return r || fetch(req); });
  }));
});
