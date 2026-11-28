/* app.js — ASCEND, moteur.
   Version de l'appli : 1.0 (LOT 3 : moteur complet).
   JavaScript pur, sans bibliothèque.
   Base IndexedDB « ascend » : l'adresse nbf88-atelier.github.io est partagée
   avec d'éventuels autres projets, qui utilisent d'autres noms de base. */

var ASCEND = (function () {
  "use strict";

  var VERSION_APPLI = "1.0";
  var VERSION_STOCKAGE = 1;
  var NOM_BASE = "ascend";
  var VERSION_BASE = 1;
  var MAGASIN_ETAT = "etat";       // une seule entrée : « donnees »
  var MAGASIN_META = "meta";       // dates, alertes, protection
  var MAGASIN_ILLISIBLE = "illisible"; // copies de données abîmées
  var CLE_DONNEES = "donnees";
  var JOURS_SAUVEGARDE = 7;
  var SEUIL_QUOTA_LIBRE = 0.10;    // alerte si moins de 10 % du quota reste libre

  var ALERTES = {
    sauvegarde_ancienne: "Sauvegarde de plus de 7 jours. Exporte-la.",
    quota_presque_plein: "Stockage presque plein. Exporte une sauvegarde, libère de l'espace."
  };

  /* Messages d'erreur : une cause et une correction, 10 mots au plus chacune. */
  var MESSAGES = {
    stockage_indisponible: {
      cause: "Stockage impossible : rien n'est enregistré.",
      correction: "Quitte la navigation privée, puis rouvre l'appli."
    },
    stockage_plein: {
      cause: "Plus de place pour les données de l'appli.",
      correction: "Exporte une sauvegarde, puis libère de l'espace sur l'iPhone."
    },
    enregistrement_echoue: {
      cause: "L'enregistrement a échoué : rien n'a changé.",
      correction: "Réessaie. Si ça recommence, exporte une sauvegarde."
    },
    donnees_illisibles: {
      cause: "Les données enregistrées sont abîmées.",
      correction: "Restaure ta dernière sauvegarde. Les données abîmées sont gardées."
    },
    version_future: {
      cause: "Données créées par une version plus récente.",
      correction: "Recharge la page pour obtenir la dernière version."
    }
  };

  function erreur(code, detail) {
    var m = MESSAGES[code] || { cause: code, correction: "" };
    return { ok: false, code: code, cause: m.cause, correction: m.correction, detail: detail || null };
  }

  function copie(o) { return JSON.parse(JSON.stringify(o)); }

  /* Taille en octets UTF-8 d'un texte. */
  function octetsUtf8(texte) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(texte).length;
    return unescape(encodeURIComponent(texte)).length;
  }

  /* Semaine ISO, du lundi au dimanche, à l'heure de l'iPhone : « 2026-W49 ». */
  function semaineIso(date) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    var jour = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - jour + 3);
    var annee = d.getFullYear();
    var premierJeudi = new Date(annee, 0, 4);
    var n = 1 + Math.round(((d - premierJeudi) / 86400000 - 3 + ((premierJeudi.getDay() + 6) % 7)) / 7);
    return annee + "-W" + (n < 10 ? "0" + n : n);
  }

  /* « Stockage utilisé : X Ko » (1 Ko = 1024 octets, arrondi au Ko supérieur). */
  function texteTaille(octets) {
    return "Stockage utilisé : " + Math.ceil(octets / 1024) + " Ko";
  }

  function texteProtection(protege) {
    return "Données protégées : " + (protege ? "oui" : "non");
  }

  /* ---------- État de départ ---------- */
  /* Matériel de départ : identique à l'exemple de profils du contrat (vérifié par les tests). */
  var PROFILS_DEPART = {"contrat": "ascend", "type": "profils", "version": "1.1", "mise_a_jour": "2026-11-28", "profil_par_defaut": "maison_actuel", "profils": [{"id": "maison_actuel", "nom": "Maison", "lieu": "maison", "paires": [{"id": "halteres_vis", "nom": "Haltères à vis", "charges_kg": [2.5, 5, 7.5, 10], "reglage_rapide": false}], "poids_seuls": [{"id": "haltere_assemble", "nom": "Haltère assemblé", "objet": "haltere", "charge_kg": 12.5, "utilise_paire": "halteres_vis", "note": "Utilise les deux haltères à vis."}, {"id": "kettlebell_12", "nom": "Kettlebell", "objet": "kettlebell", "charge_kg": 12}], "banc": ["droit", "plat", "incline_30", "incline_45"], "tapis": true, "mur": true}, {"id": "maison_noel", "nom": "Maison avec BRAINGAIN", "lieu": "maison", "disponible_a_partir_du": "2026-12-25", "paires": [{"id": "braingain", "nom": "Haltères BRAINGAIN", "charges_kg": [2.5, 3.5, 4.5, 5.5, 6.5, 8, 9, 10, 11.5, 13.5, 16, 18, 20.5, 22.5, 24], "reglage_rapide": true, "a_confirmer": true}, {"id": "halteres_vis", "nom": "Haltères à vis", "charges_kg": [2.5, 5, 7.5, 10], "reglage_rapide": false}], "poids_seuls": [{"id": "haltere_assemble", "nom": "Haltère assemblé", "objet": "haltere", "charge_kg": 12.5, "utilise_paire": "halteres_vis", "note": "Utilise les deux haltères à vis."}, {"id": "kettlebell_12", "nom": "Kettlebell", "objet": "kettlebell", "charge_kg": 12}], "banc": ["droit", "plat", "incline_30", "incline_45"], "tapis": true, "mur": true}, {"id": "parents", "nom": "Chez mes parents", "lieu": "parents", "paires": [], "poids_seuls": [], "banc": [], "tapis": true, "mur": true}]};
  var ID_BRAINGAIN = "braingain";
  var DATE_BRAINGAIN = "2026-12-25";
  var CHARGES_BRAINGAIN = [2.5, 3.5, 4.5, 5.5, 6.5, 8, 9, 10, 11.5, 13.5, 16, 18, 20.5, 22.5, 24];
  var JAMAIS = "9999-12-31"; // date interne : profil indisponible tant que non confirmé

  function etatInitial() {
    return {
      reglages: { profil_actif: "maison_actuel", programme_actif: null, braingain_confirme: false },
      materiel: copie(PROFILS_DEPART),
      programmes: [],
      records: [],
      historique: [],
      suivi_quotidien: [],
      mesures: [],
      journal_ecran: []
    };
  }

  var PARTIES = ["reglages", "materiel", "programmes", "records", "historique",
                 "suivi_quotidien", "mesures", "journal_ecran"];

  /* ---------- Outils IndexedDB ---------- */
  function requete(r) {
    return new Promise(function (ok, ko) {
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { ko(r.error); };
    });
  }

  /* Une transaction : se termine en entier (complete) ou pas du tout (abort, error). */
  function transaction(base, magasins, mode, travail) {
    return new Promise(function (ok, ko) {
      var tx, resultat;
      try { tx = base.transaction(magasins, mode); } catch (e) { ko(e); return; }
      tx.oncomplete = function () { ok(resultat); };
      tx.onabort = function () { ko(tx.error || new Error("transaction annulée")); };
      tx.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); };
      try {
        resultat = travail(tx);
      } catch (e) {
        try { tx.abort(); } catch (e2) { /* déjà terminée */ }
        ko(e);
      }
    });
  }

  function estPlein(e) {
    return !!e && (e.name === "QuotaExceededError" || /quota/i.test(String(e.message)));
  }

  /* ---------- Stockage ----------
     options : { idb, navigateur, horloge }
     idb : l'objet indexedDB (window.indexedDB). navigateur : window.navigator.
     horloge : fonction qui renvoie la date courante (pour les tests). */
  function creerStockage(options) {
    options = options || {};
    var idb = options.idb;
    var nav = options.navigateur || null;
    var horloge = options.horloge || function () { return new Date(); };
    var base = null;
    var memoire = null;       // dernier état enregistré avec succès
    var tailleMemoire = 0;    // octets UTF-8 de l'enveloppe enregistrée
    var file = Promise.resolve(); // les enregistrements passent l'un après l'autre

    function ouvrir() {
      if (base) return Promise.resolve(base);
      return new Promise(function (ok, ko) {
        var r;
        try {
          if (!idb || typeof idb.open !== "function") throw new Error("IndexedDB absent");
          r = idb.open(NOM_BASE, VERSION_BASE);
        } catch (e) { ko(e); return; }
        r.onupgradeneeded = function () {
          var b = r.result;
          if (!b.objectStoreNames.contains(MAGASIN_ETAT)) b.createObjectStore(MAGASIN_ETAT);
          if (!b.objectStoreNames.contains(MAGASIN_META)) b.createObjectStore(MAGASIN_META);
          if (!b.objectStoreNames.contains(MAGASIN_ILLISIBLE)) b.createObjectStore(MAGASIN_ILLISIBLE);
        };
        r.onsuccess = function () { base = r.result; ok(base); };
        r.onerror = function () { ko(r.error || new Error("ouverture refusée")); };
        r.onblocked = function () { ko(new Error("base bloquée")); };
      });
    }

    function enveloppe(etat) {
      return {
        version_stockage: VERSION_STOCKAGE,
        version_appli: VERSION_APPLI,
        enregistre_le: horloge().toISOString(),
        donnees: etat
      };
    }

    function enveloppeValide(env) {
      if (!env || typeof env !== "object" || typeof env.version_stockage !== "number") return false;
      if (!env.donnees || typeof env.donnees !== "object") return false;
      for (var i = 0; i < PARTIES.length; i++) if (!(PARTIES[i] in env.donnees)) return false;
      return true;
    }

    /* Écrit l'état complet, et d'éventuelles infos meta, dans UNE transaction. */
    function ecrire(etat, metas) {
      var env = enveloppe(etat);
      var texte = JSON.stringify(env);
      return transaction(base, [MAGASIN_ETAT, MAGASIN_META], "readwrite", function (tx) {
        tx.objectStore(MAGASIN_ETAT).put(texte, CLE_DONNEES);
        if (metas) for (var k in metas) tx.objectStore(MAGASIN_META).put(metas[k], k);
      }).then(function () {
        tailleMemoire = octetsUtf8(texte);
        return { ok: true };
      }, function (e) {
        return estPlein(e) ? erreur("stockage_plein") : erreur("enregistrement_echoue", String(e && e.message));
      });
    }

    function lireMeta(cle) {
      return transaction(base, [MAGASIN_META], "readonly", function (tx) {
        var out = {};
        tx.objectStore(MAGASIN_META).get(cle).onsuccess = function (ev) { out.v = ev.target.result; };
        return out;
      }).then(function (o) { return o.v === undefined ? null : o.v; });
    }

    function ecrireMeta(valeurs) {
      return transaction(base, [MAGASIN_META], "readwrite", function (tx) {
        for (var k in valeurs) tx.objectStore(MAGASIN_META).put(valeurs[k], k);
      }).then(function () { return { ok: true }; }, function (e) {
        return estPlein(e) ? erreur("stockage_plein") : erreur("enregistrement_echoue", String(e && e.message));
      });
    }

    /* Charge les données. Premier lancement : état de départ, protection demandée. */
    function charger() {
      return ouvrir().then(function () {
        return transaction(base, [MAGASIN_ETAT], "readonly", function (tx) {
          var out = {};
          tx.objectStore(MAGASIN_ETAT).get(CLE_DONNEES).onsuccess = function (ev) { out.v = ev.target.result; };
          return out;
        });
      }).then(function (out) {
        var brut = out.v;
        if (brut === undefined) return premierLancement();
        var env = null;
        try { env = JSON.parse(brut); } catch (e) { env = null; }
        if (!enveloppeValide(env)) return garderIllisible(brut);
        if (env.version_stockage > VERSION_STOCKAGE) return erreur("version_future");
        if (env.donnees.materiel === null) env.donnees.materiel = copie(PROFILS_DEPART); // données d'une version antérieure
        memoire = env.donnees;
        tailleMemoire = octetsUtf8(brut);
        return { ok: true, etat: copie(memoire), nouveau: false };
      }, function (e) {
        return erreur("stockage_indisponible", String(e && e.message));
      });
    }

    function premierLancement() {
      var depart = etatInitial();
      return demanderProtection().then(function (protege) {
        return ecrire(depart, {
          cree_le: horloge().toISOString(),
          protection: protege,
          derniere_sauvegarde: null
        });
      }).then(function (r) {
        if (!r.ok) return r;
        memoire = depart;
        return { ok: true, etat: copie(depart), nouveau: true };
      });
    }

    /* Jamais d'effacement silencieux : la copie abîmée est gardée à part. */
    function garderIllisible(brut) {
      return transaction(base, [MAGASIN_ILLISIBLE], "readwrite", function (tx) {
        tx.objectStore(MAGASIN_ILLISIBLE).put(brut, horloge().toISOString());
      }).then(function () { return erreur("donnees_illisibles"); },
              function () { return erreur("donnees_illisibles"); });
    }

    /* navigator.storage.persist(), demandé au premier lancement seulement. */
    function demanderProtection() {
      try {
        if (nav && nav.storage && typeof nav.storage.persist === "function") {
          return Promise.resolve(nav.storage.persist()).then(function (v) { return v === true; },
                                                              function () { return false; });
        }
      } catch (e) { /* sans effet */ }
      return Promise.resolve(false);
    }

    /* État de la protection : relu sur l'iPhone si possible, sinon la valeur notée. */
    function donneesProtegees() {
      var noter = function () { return lireMeta("protection").then(function (v) { return v === true; }); };
      try {
        if (nav && nav.storage && typeof nav.storage.persisted === "function") {
          return Promise.resolve(nav.storage.persisted()).then(function (v) { return v === true; }, noter);
        }
      } catch (e) { /* sans effet */ }
      return noter();
    }

    function texteProtectionActuelle() {
      return donneesProtegees().then(texteProtection);
    }

    /* Applique une modification. Si elle échoue, rien ne change. */
    function modifier(fonction) {
      var suite = file.then(function () {
        if (memoire === null) return charger();
        return { ok: true };
      }).then(function (c) {
        if (!c.ok) return c;
        var brouillon = copie(memoire);
        var retour;
        try { retour = fonction(brouillon); } catch (e) {
          return { ok: false, code: "modification_impossible", cause: String(e && e.message), correction: "" };
        }
        if (retour && retour.ok === false) return retour;
        return ecrire(brouillon).then(function (r) {
          if (!r.ok) return r;
          memoire = brouillon;
          return { ok: true, etat: copie(memoire) };
        });
      });
      file = suite.then(function () {}, function () {});
      return suite;
    }

    function lire() { return memoire === null ? null : copie(memoire); }

    function tailleDonnees() { return tailleMemoire; }

    function texteTailleActuelle() { return texteTaille(tailleMemoire); }

    /* À appeler par l'export du LOT 5, après une sauvegarde réussie. */
    function marquerSauvegarde(date) {
      return ouvrir().then(function () {
        return ecrireMeta({ derniere_sauvegarde: (date || horloge()).toISOString() });
      });
    }

    /* Alertes, chacune une fois par semaine ISO au plus.
       - sauvegarde : plus de 7 jours depuis la dernière sauvegarde exportée
         (sans sauvegarde : plus de 7 jours depuis le premier lancement) ;
       - quota : moins de 10 % du quota encore libre. */
    function alertes(dateDuJour) {
      var jour = dateDuJour || horloge();
      var semaine = semaineIso(jour);
      var liste = [];
      return ouvrir().then(function () {
        return Promise.all([lireMeta("derniere_sauvegarde"), lireMeta("cree_le"),
                            lireMeta("alerte_sauvegarde"), lireMeta("alerte_quota"), estimer()]);
      }).then(function (v) {
        var reference = v[0] || v[1];
        var aNoter = {};
        if (reference) {
          var jours = (jour - new Date(reference)) / 86400000;
          if (jours > JOURS_SAUVEGARDE && v[2] !== semaine) {
            liste.push({ code: "sauvegarde_ancienne", message: ALERTES.sauvegarde_ancienne });
            aNoter.alerte_sauvegarde = semaine;
          }
        }
        var est = v[4];
        if (est && est.quota > 0 && (est.quota - est.usage) / est.quota < SEUIL_QUOTA_LIBRE && v[3] !== semaine) {
          liste.push({ code: "quota_presque_plein", message: ALERTES.quota_presque_plein });
          aNoter.alerte_quota = semaine;
        }
        if (Object.keys(aNoter).length === 0) return liste;
        return ecrireMeta(aNoter).then(function () { return liste; });
      });
    }

    function estimer() {
      try {
        if (nav && nav.storage && typeof nav.storage.estimate === "function") {
          return Promise.resolve(nav.storage.estimate()).then(function (e) { return e; }, function () { return null; });
        }
      } catch (e) { /* sans effet */ }
      return Promise.resolve(null);
    }

    /* Efface toute la base ASCEND, jamais celles d'un autre projet. */
    function effacerTout(confirmation) {
      if (confirmation !== "EFFACER") {
        return Promise.resolve({ ok: false, code: "confirmation_absente", cause: "Effacement non confirmé.", correction: "Tape EFFACER pour confirmer." });
      }
      if (base) { base.close(); base = null; }
      memoire = null; tailleMemoire = 0;
      return new Promise(function (ok) {
        var r = idb.deleteDatabase(NOM_BASE);
        r.onsuccess = function () { ok({ ok: true }); };
        r.onerror = function () { ok(erreur("enregistrement_echoue")); };
        r.onblocked = function () { ok(erreur("enregistrement_echoue", "base bloquée")); };
      });
    }

    function fermer() { if (base) { base.close(); base = null; } }

    return { charger: charger, modifier: modifier, lire: lire, effacerTout: effacerTout,
             tailleDonnees: tailleDonnees, texteTaille: texteTailleActuelle,
             donneesProtegees: donneesProtegees, texteProtection: texteProtectionActuelle,
             marquerSauvegarde: marquerSauvegarde, alertes: alertes, fermer: fermer };
  }


  /* ==========================================================
     VÉRIFICATION DU MODÈLE (JSON Schema 2020-12, partie utilisée)
     Le contrôle couvre exactement les mots-clés relevés dans les
     5 schémas du contrat. Tout autre mot-clé fait échouer la
     vérification : « mot-clé non géré : X ».
     ========================================================== */
  var MOTS_CLES_CONTROLES = ["$ref", "additionalProperties", "allOf", "const", "contains",
    "else", "enum", "exclusiveMinimum", "format", "if", "items", "maxItems", "maxLength",
    "maximum", "minItems", "minLength", "minProperties", "minimum", "multipleOf", "not",
    "oneOf", "pattern", "properties", "required", "then", "type", "uniqueItems"];
  var MOTS_CLES_NEUTRES = ["$defs", "$id", "$schema", "title", "description", "examples"];
  var TYPES_GERES = ["array", "boolean", "integer", "null", "number", "object", "string"];
  var FORMATS_GERES = ["date", "date-time"];

  function contient(liste, x) { return liste.indexOf(x) !== -1; }

  /* Cherche les mots-clés non gérés, seulement aux places où se trouve un schéma. */
  function motsClesNonGeres(schema, chemin, trouves) {
    if (typeof schema === "boolean") return trouves;
    if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
      trouves.push({ mot_cle: "(schéma invalide)", chemin: chemin }); return trouves;
    }
    for (var k in schema) {
      if (!Object.prototype.hasOwnProperty.call(schema, k)) continue;
      var v = schema[k];
      if (contient(MOTS_CLES_NEUTRES, k) || k.indexOf("x-") === 0) {
        if (k === "$defs") for (var d in v) motsClesNonGeres(v[d], chemin + "/$defs/" + d, trouves);
        continue;
      }
      if (!contient(MOTS_CLES_CONTROLES, k)) { trouves.push({ mot_cle: k, chemin: chemin }); continue; }
      if (k === "properties") { for (var p in v) motsClesNonGeres(v[p], chemin + "/properties/" + p, trouves); }
      else if (k === "allOf" || k === "oneOf") { for (var i = 0; i < v.length; i++) motsClesNonGeres(v[i], chemin + "/" + k + "/" + i, trouves); }
      else if (k === "items" || k === "not" || k === "if" || k === "then" || k === "else" || k === "contains") { motsClesNonGeres(v, chemin + "/" + k, trouves); }
      else if (k === "additionalProperties" && typeof v === "object") { motsClesNonGeres(v, chemin + "/" + k, trouves); }
      else if (k === "type") {
        var ts = Array.isArray(v) ? v : [v];
        for (var j = 0; j < ts.length; j++) if (!contient(TYPES_GERES, ts[j])) trouves.push({ mot_cle: "type " + ts[j], chemin: chemin });
      }
      else if (k === "format" && !contient(FORMATS_GERES, v)) { trouves.push({ mot_cle: "format " + v, chemin: chemin }); }
    }
    return trouves;
  }

  function egalJson(a, b) {
    if (a === b) return true;
    if (typeof a !== typeof b) return false;
    if (a === null || b === null) return false;
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (!egalJson(a[i], b[i])) return false;
      return true;
    }
    if (typeof a === "object") {
      if (Array.isArray(b)) return false;
      var ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (var j = 0; j < ka.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(b, ka[j]) || !egalJson(a[ka[j]], b[ka[j]])) return false;
      }
      return true;
    }
    return false;
  }

  function typeJson(x) {
    if (x === null) return "null";
    if (Array.isArray(x)) return "array";
    if (typeof x === "number") return "number";
    return typeof x; // string, boolean, object
  }

  function estDuType(x, t) {
    if (t === "integer") return typeof x === "number" && isFinite(x) && Math.floor(x) === x;
    if (t === "number") return typeof x === "number" && isFinite(x);
    return typeJson(x) === t;
  }

  function dateValide(a, m, j) {
    if (m < 1 || m > 12 || j < 1) return false;
    var jours = [31, (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return j <= jours[m - 1];
  }

  function formatValide(format, x) {
    if (typeof x !== "string") return true;
    var r;
    if (format === "date") {
      r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(x);
      return !!r && dateValide(+r[1], +r[2], +r[3]);
    }
    if (format === "date-time") {
      r = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|([+-])(\d{2}):(\d{2}))$/.exec(x);
      if (!r || !dateValide(+r[1], +r[2], +r[3])) return false;
      if (+r[4] > 23 || +r[5] > 59 || +r[6] > 59) return false;
      if (r[9] && (+r[10] > 23 || +r[11] > 59)) return false;
      return true;
    }
    return false;
  }

  function longueur(texte) { return Array.from(texte).length; }

  function pointeur(doc, fragment) {
    if (fragment === "" || fragment === "/") return doc;
    var parts = fragment.split("/").slice(1);
    var cur = doc;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].replace(/~1/g, "/").replace(/~0/g, "~");
      if (cur === null || typeof cur !== "object" || !(p in cur)) return undefined;
      cur = cur[p];
    }
    return cur;
  }

  /* Crée un validateur pour un ensemble de schémas (identifiés par leur $id). */
  function creerValidateur(schemas) {
    var registre = {};
    var nonGeres = [];
    for (var i = 0; i < schemas.length; i++) {
      var sc = schemas[i];
      registre[sc.$id] = sc;
      motsClesNonGeres(sc, sc.$id, nonGeres);
    }
    if (nonGeres.length) {
      return { ok: false, code: "mot_cle_non_gere", cause: "mot-clé non géré : " + nonGeres[0].mot_cle,
               correction: "Mets à jour l'appli avant ce contrat.", details: nonGeres };
    }

    function resoudre(ref, base) {
      var diese = ref.indexOf("#");
      var adresse = diese === -1 ? ref : ref.slice(0, diese);
      var fragment = diese === -1 ? "" : ref.slice(diese + 1);
      var cible = base;
      if (adresse) {
        var absolue = /^[a-z]+:/i.test(adresse) ? adresse : base.$id.replace(/[^\/]*$/, "") + adresse;
        cible = registre[absolue];
        if (!cible) return { schema: undefined, base: base };
      }
      return { schema: pointeur(cible, fragment), base: cible };
    }

    /* Renvoie la liste des erreurs (vide si conforme). */
    function verifier(schema, x, chemin, base, erreurs) {
      if (schema === true) return erreurs;
      if (schema === false) { erreurs.push({ chemin: chemin, mot_cle: "false", message: "Aucune valeur permise ici." }); return erreurs; }
      function e(mot, msg) { erreurs.push({ chemin: chemin || "/", mot_cle: mot, message: msg }); }
      function passe(sous, base2) { return verifier(sous, x, chemin, base2 || base, []).length === 0; }

      if ("$ref" in schema) {
        var r = resoudre(schema.$ref, base);
        if (r.schema === undefined) e("$ref", "Référence introuvable : " + schema.$ref);
        else verifier(r.schema, x, chemin, r.base, erreurs);
      }
      if ("type" in schema) {
        var types = Array.isArray(schema.type) ? schema.type : [schema.type];
        var bon = false;
        for (var t = 0; t < types.length; t++) if (estDuType(x, types[t])) { bon = true; break; }
        if (!bon) { e("type", "Type attendu : " + types.join(" ou ") + "."); return erreurs; }
      }
      if ("const" in schema && !egalJson(x, schema.const)) e("const", "Valeur attendue : " + JSON.stringify(schema.const) + ".");
      if ("enum" in schema) {
        var dans = false;
        for (var n = 0; n < schema.enum.length; n++) if (egalJson(x, schema.enum[n])) { dans = true; break; }
        if (!dans) e("enum", "Valeur non permise : " + JSON.stringify(x) + ".");
      }
      if (typeof x === "number") {
        if ("minimum" in schema && x < schema.minimum) e("minimum", "Valeur trop petite : " + x + ".");
        if ("maximum" in schema && x > schema.maximum) e("maximum", "Valeur trop grande : " + x + ".");
        if ("exclusiveMinimum" in schema && x <= schema.exclusiveMinimum) e("exclusiveMinimum", "Valeur trop petite : " + x + ".");
        if ("multipleOf" in schema) {
          var q = x / schema.multipleOf;
          if (!isFinite(q) || Math.floor(q) !== q) e("multipleOf", "Valeur hors pas de " + schema.multipleOf + ".");
        }
      }
      if (typeof x === "string") {
        if ("minLength" in schema && longueur(x) < schema.minLength) e("minLength", "Texte trop court.");
        if ("maxLength" in schema && longueur(x) > schema.maxLength) e("maxLength", "Texte trop long.");
        if ("pattern" in schema && !new RegExp(schema.pattern, "u").test(x)) e("pattern", "Écriture non permise : " + x + ".");
        if ("format" in schema && !formatValide(schema.format, x)) e("format", "Date mal écrite : " + x + ".");
      }
      if (Array.isArray(x)) {
        if ("minItems" in schema && x.length < schema.minItems) e("minItems", "Liste trop courte.");
        if ("maxItems" in schema && x.length > schema.maxItems) e("maxItems", "Liste trop longue.");
        if (schema.uniqueItems === true) {
          for (var a = 0; a < x.length; a++) for (var b = a + 1; b < x.length; b++) {
            if (egalJson(x[a], x[b])) { e("uniqueItems", "Élément en double dans la liste."); a = x.length; break; }
          }
        }
        if ("items" in schema) for (var it = 0; it < x.length; it++) verifier(schema.items, x[it], chemin + "/" + it, base, erreurs);
        if ("contains" in schema) {
          var trouve = false;
          for (var c = 0; c < x.length; c++) if (verifier(schema.contains, x[c], chemin + "/" + c, base, []).length === 0) { trouve = true; break; }
          if (!trouve) e("contains", "Élément attendu absent de la liste.");
        }
      }
      if (x !== null && typeof x === "object" && !Array.isArray(x)) {
        var cles = Object.keys(x);
        if ("minProperties" in schema && cles.length < schema.minProperties) e("minProperties", "Objet vide.");
        if ("required" in schema) for (var rq = 0; rq < schema.required.length; rq++) {
          if (!Object.prototype.hasOwnProperty.call(x, schema.required[rq])) e("required", "Champ obligatoire absent : " + schema.required[rq] + ".");
        }
        var props = schema.properties || {};
        for (var k = 0; k < cles.length; k++) {
          var cle = cles[k];
          if (Object.prototype.hasOwnProperty.call(props, cle)) verifier(props[cle], x[cle], chemin + "/" + cle, base, erreurs);
          else if ("additionalProperties" in schema) {
            if (schema.additionalProperties === false) e("additionalProperties", "Champ non prévu : " + cle + ".");
            else verifier(schema.additionalProperties, x[cle], chemin + "/" + cle, base, erreurs);
          }
        }
      }
      if ("allOf" in schema) for (var al = 0; al < schema.allOf.length; al++) verifier(schema.allOf[al], x, chemin, base, erreurs);
      if ("oneOf" in schema) {
        var nb = 0;
        for (var o = 0; o < schema.oneOf.length; o++) if (passe(schema.oneOf[o])) nb++;
        if (nb !== 1) e("oneOf", nb === 0 ? "Aucune forme permise ne correspond." : "Plusieurs formes correspondent.");
      }
      if ("not" in schema && passe(schema.not)) e("not", "Forme interdite ici.");
      if ("if" in schema) {
        if (passe(schema["if"])) { if ("then" in schema) verifier(schema.then, x, chemin, base, erreurs); }
        else if ("else" in schema) verifier(schema["else"], x, chemin, base, erreurs);
      }
      return erreurs;
    }

    return {
      ok: true,
      /* nom : « programme », « bilan »… ou un $id complet. */
      valider: function (nom, doc) {
        var id = registre[nom] ? nom : null;
        if (!id) for (var k in registre) { var fin = "/" + nom + ".schema.json"; if (k.slice(-fin.length) === fin) id = k; }
        if (!id) return { ok: false, erreurs: [{ chemin: "/", mot_cle: "$ref", message: "Modèle inconnu : " + nom + "." }] };
        var errs = verifier(registre[id], doc, "", registre[id], []);
        return { ok: errs.length === 0, erreurs: errs };
      }
    };
  }

  /* JSON Patch strict (RFC 6902) : add, remove, replace. Sert à rejouer les tests du contrat. */
  function appliquerPatch(doc, operations) {
    doc = copie(doc);
    for (var i = 0; i < operations.length; i++) {
      var o = operations[i];
      var parts = o.path.split("/").slice(1).map(function (p) { return p.replace(/~1/g, "/").replace(/~0/g, "~"); });
      var parent = doc;
      for (var j = 0; j < parts.length - 1; j++) {
        var p = parts[j];
        if (parent === null || typeof parent !== "object") throw new Error("chemin parent absent : " + o.path);
        parent = Array.isArray(parent) ? parent[+p] : parent[p];
        if (parent === undefined || (Array.isArray(parent) === false && typeof parent !== "object")) throw new Error("chemin parent absent : " + o.path);
      }
      var k = parts[parts.length - 1];
      if (Array.isArray(parent)) {
        if (k === "-") { if (o.op !== "add") throw new Error("« - » réservé à add : " + o.path); parent.push(o.value); continue; }
        if (!/^\d+$/.test(k)) throw new Error("index invalide : " + o.path);
        var n = +k;
        if (o.op === "add") { if (n > parent.length) throw new Error("index hors liste : " + o.path); parent.splice(n, 0, o.value); }
        else if (n >= parent.length) throw new Error(o.op + " sur un index absent : " + o.path);
        else if (o.op === "remove") parent.splice(n, 1);
        else if (o.op === "replace") parent[n] = o.value;
        else throw new Error("opération inconnue");
      } else if (parent !== null && typeof parent === "object") {
        if (o.op === "add") parent[k] = o.value;
        else if (!Object.prototype.hasOwnProperty.call(parent, k)) throw new Error(o.op + " sur une clé absente : " + o.path);
        else if (o.op === "remove") delete parent[k];
        else if (o.op === "replace") parent[k] = o.value;
        else throw new Error("opération inconnue");
      } else throw new Error("parent non modifiable : " + o.path);
    }
    return doc;
  }

  /* ==========================================================
     RÈGLES DE L'APPLI ET DE COHÉRENCE (25 codes du contrat)
     Même résultat et même ordre que les tests du contrat.
     ========================================================== */
  var REGLES = {
    phrase_trop_longue: ["Une phrase dépasse 10 mots.", "Demande à Coach de la raccourcir."],
    mot_interdit: ["Un mot interdit apparaît dans un texte.", "Demande à Coach de le remplacer."],
    identifiant_double: ["Un identifiant apparaît deux fois.", "Demande à Coach un identifiant unique."],
    principal_dans_secondaires: ["Muscle principal répété en secondaire.", "Retire-le des muscles secondaires."],
    semaine_hors_phase: ["Numéro de semaine au-delà de la phase.", "Demande à Coach de corriger la semaine."],
    cibles_tours: ["Nombre de cibles différent du nombre de tours.", "Demande à Coach une cible par tour."],
    proposition_double: ["Deux propositions pour un même exercice de séance.", "Garde une seule proposition par exercice."],
    seance_absente: ["Proposition ou douleur liée à une séance absente.", "Vérifie l'identifiant de la séance."],
    programme_actif_absent: ["Programme actif absent de la sauvegarde.", "Restaure une sauvegarde complète."],
    profil_actif_absent: ["Profil actif absent du matériel sauvegardé.", "Restaure une sauvegarde complète."],
    exercice_inconnu: ["Exercice absent de la bibliothèque.", "Demande à Coach un exercice de exercices.json."],
    exercice_exclu: ["Exercice exclu de ta bibliothèque.", "Demande à Coach de le remplacer."],
    mesure_differente: ["Mesure différente de la bibliothèque.", "Demande à Coach la mesure de la bibliothèque."],
    profil_inconnu: ["Profil de matériel inconnu.", "Demande à Coach un profil existant."],
    profil_pas_disponible: ["Profil pas encore disponible à cette date.", "Attends sa date ou demande un autre profil."],
    materiel_absent_profil: ["Matériel absent du profil de la séance.", "Demande à Coach le matériel de ce profil."],
    charge_absente_profil: ["Charge impossible avec ce matériel.", "Demande à Coach une charge de ton matériel."],
    repos_avant_reglage: ["Moins de 90 s avant un bloc à régler.", "Demande à Coach au moins 90 s."],
    charge_baissee_pas_plus_legere: ["Charge baissée pas plus légère.", "Demande à Coach une charge plus légère."],
    meme_paire_sans_reglage_rapide: ["Charge baissée sur une paire lente à régler.", "Demande à Coach une autre paire."],
    methode_sur_duree: ["Méthode impossible sur un exercice en durée.", "Demande à Coach de retirer la méthode."],
    equipement_absent_profil: ["Banc, réglage, tapis ou mur absent du profil.", "Demande à Coach un exercice faisable ici."],
    type_charge_incompatible: ["Exercice à deux haltères avec un seul poids.", "Demande à Coach une paire d'haltères."],
    objet_incompatible: ["Mauvais objet : haltère ou kettlebell.", "Demande à Coach le bon matériel."],
    conflit_reglage_bloc: ["Deux charges dans un bloc sans réglage rapide.", "Demande à Coach de séparer les blocs."]
  };
  var MODELE = ["Le fichier ne suit pas le modèle du contrat.", "Demande à Coach de corriger le champ indiqué."];
  var MOTS_INTERDITS = ["serie", "series", "set", "sets", "rpe", "echec", "echecs", "max", "tempo"];
  var OBJETS = { haltere: "halteres", kettlebell: "kettlebell" };

  /* place : { seance: objet séance, bloc: index, exercice: objet exercice, nom: nom de bibliothèque } */
  function refus(niveau, code, place, detail) {
    var m = niveau === "schema" ? MODELE : REGLES[code];
    var r = { ok: false, niveau: niveau, code: code, cause: m[0], correction: m[1], ou: null, detail: detail || null,
              seance_id: null, seance_nom: null, bloc: null, exercice_id: null, exercice_nom: null };
    if (typeof place === "string") { r.ou = place; return r; }
    if (place) {
      if (place.seance) { r.seance_id = place.seance.id; r.seance_nom = place.seance.nom; }
      if (place.bloc !== undefined && place.bloc !== null) r.bloc = place.bloc + 1;
      if (place.exercice) { r.exercice_id = place.exercice.id; r.exercice_nom = place.nom || null; }
      if (place.texte) r.detail = place.texte;
      r.ou = texteLieu(r);
    }
    return r;
  }

  /* « Séance « Séance unique », bloc 4, Oiseau haltères sur banc incliné (oiseau_banc_incline). » */
  function texteLieu(r) {
    var morceaux = [];
    if (r.seance_nom) morceaux.push("Séance « " + r.seance_nom + " »");
    if (r.bloc) morceaux.push("bloc " + r.bloc);
    if (r.exercice_id) morceaux.push(r.exercice_nom ? r.exercice_nom + " (" + r.exercice_id + ")" : r.exercice_id);
    return morceaux.length ? morceaux.join(", ") + "." : null;
  }

  function normaliser(t) {
    return t.toLowerCase().normalize("NFD").replace(/[^\x00-\x7f]/g, "");
  }

  function phrases(o, acc) {
    if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) phrases(o[i], acc); }
    else if (o !== null && typeof o === "object") {
      for (var k in o) {
        var v = o[k];
        if ((k === "intention" || k === "but" || k === "note_change" || k === "position") && typeof v === "string") acc.push(v);
        else if (k === "ce_qui_change" || k === "rappels" || k === "reglage" || k === "consignes") {
          if (Array.isArray(v)) for (var j = 0; j < v.length; j++) if (typeof v[j] === "string") acc.push(v[j]);
        }
        else phrases(v, acc);
      }
    }
    return acc;
  }

  function enDouble(liste) {
    var vus = {};
    for (var i = 0; i < liste.length; i++) { if (vus[liste[i]]) return liste[i]; vus[liste[i]] = true; }
    return null;
  }

  /* Règles de l'appli, sur un seul fichier. */
  function reglesAppli(type, doc, bibliotheque) {
    var nomsBib = {};
    if (bibliotheque && bibliotheque.exercices) bibliotheque.exercices.forEach(function (x) { nomsBib[x.id] = x.nom; });
    var acc = phrases(doc, []);
    for (var i = 0; i < acc.length; i++) {
      var mots = acc[i].trim().split(/\s+/).filter(Boolean);
      if (mots.length > 10) return refus("appli", "phrase_trop_longue", "« " + acc[i] + " »");
      var simples = normaliser(acc[i]).match(/[a-z]+/g) || [];
      for (var w = 0; w < simples.length; w++) if (contient(MOTS_INTERDITS, simples[w])) return refus("appli", "mot_interdit", "« " + acc[i] + " »");
    }
    var d;
    if (type === "bibliotheque") {
      d = enDouble(doc.exercices.map(function (e) { return e.id; }));
      if (d) return refus("appli", "identifiant_double", d);
      for (var b = 0; b < doc.exercices.length; b++) {
        var ex = doc.exercices[b];
        if (contient(ex.muscles_secondaires, ex.muscle_principal)) return refus("appli", "principal_dans_secondaires", ex.id);
      }
    }
    if (type === "programme") {
      if (doc.phase.semaine_numero > doc.phase.semaines_total) return refus("appli", "semaine_hors_phase", "semaine " + doc.phase.semaine_numero);
      d = enDouble(doc.seances.map(function (s) { return s.id; }));
      if (d) return refus("appli", "identifiant_double", d);
      for (var si = 0; si < doc.seances.length; si++) {
        var se = doc.seances[si];
        for (var bi = 0; bi < se.blocs.length; bi++) {
          var bl = se.blocs[bi];
          for (var ei = 0; ei < bl.exercices.length; ei++) {
            var e = bl.exercices[ei];
            if (Array.isArray(e.cible) && e.cible.length !== bl.tours) return refus("appli", "cibles_tours", { seance: se, bloc: bi, exercice: e, nom: nomsBib[e.id] });
          }
        }
      }
    }
    if (type === "bilan") {
      d = enDouble(doc.propositions_suivi.map(function (p) { return p.seance_id + "\u0000" + p.id; }));
      if (d) return refus("appli", "proposition_double", d.replace("\u0000", ", "));
      var ids = doc.seances.map(function (s) { return s.seance_id; });
      var liees = doc.propositions_suivi.concat(doc.douleurs);
      for (var q = 0; q < liees.length; q++) if (!contient(ids, liees[q].seance_id)) return refus("appli", "seance_absente", liees[q].seance_id);
    }
    if (type === "sauvegarde") {
      var pa = doc.reglages.programme_actif;
      if (pa !== null && !contient(doc.programmes.map(function (p) { return p.id; }), pa)) return refus("appli", "programme_actif_absent", pa);
      if (!contient(doc.materiel.profils.map(function (p) { return p.id; }), doc.reglages.profil_actif)) return refus("appli", "profil_actif_absent", doc.reglages.profil_actif);
    }
    return null;
  }


  /* Cohérence d'un programme avec la bibliothèque, les profils et la date du jour (AAAA-MM-JJ). */
  function coherence(prog, bib, prof, jour) {
    var B = {}, P = {};
    bib.exercices.forEach(function (e) { B[e.id] = e; });
    prof.profils.forEach(function (p) { P[p.id] = p; });
    for (var si = 0; si < prog.seances.length; si++) {
      var s = prog.seances[si];
      if (!P[s.profil]) return refus("coherence", "profil_inconnu", { seance: s, texte: "Profil : " + s.profil + "." });
      var pf = P[s.profil];
      if (pf.disponible_a_partir_du && jour < pf.disponible_a_partir_du) return refus("coherence", "profil_pas_disponible", { seance: s, texte: "Profil " + s.profil + " disponible le " + pf.disponible_a_partir_du + "." });
      var mats = {};
      pf.paires.forEach(function (m) { mats[m.id] = { genre: "paire", m: m }; });
      pf.poids_seuls.forEach(function (m) { mats[m.id] = { genre: "seul", m: m }; });
      var charges = function (mid) { var x = mats[mid]; return x.genre === "paire" ? x.m.charges_kg : [x.m.charge_kg]; };
      var dansListe = function (v, l) { for (var i = 0; i < l.length; i++) if (l[i] === v) return true; return false; };
      var bl = s.blocs;
      for (var bi = 0; bi < bl.length; bi++) {
        var b = bl[bi];
        if (bi + 1 < bl.length && bl[bi + 1].reglage && bl[bi + 1].reglage.length && b.repos_avant_bloc_suivant_s < 90) return refus("coherence", "repos_avant_reglage", { seance: s, bloc: bi });
        for (var ei = 0; ei < b.exercices.length; ei++) {
          var e = b.exercices[ei];
          var L = B[e.id];
          var ou = { seance: s, bloc: bi, exercice: e, nom: L ? L.nom : null };
          if (!L) return refus("coherence", "exercice_inconnu", ou);
          if (L.statut === "exclu") return refus("coherence", "exercice_exclu", ou);
          if (L.mesure !== e.mesure) return refus("coherence", "mesure_differente", ou);
          var banc = pf.banc || [];
          if (contient(L.materiel, "banc") && (banc.length === 0 || (L.reglage_banc !== "aucun" && !contient(banc, L.reglage_banc)))) return refus("coherence", "equipement_absent_profil", ou);
          if (L.reglage_banc !== "aucun" && !contient(banc, L.reglage_banc)) return refus("coherence", "equipement_absent_profil", ou);
          if (contient(L.materiel, "tapis") && !pf.tapis) return refus("coherence", "equipement_absent_profil", ou);
          if (contient(L.materiel, "mur") && !pf.mur) return refus("coherence", "equipement_absent_profil", ou);
          if (L.charge === "aucune") {
            if (e.charge_kg !== 0) return refus("coherence", "charge_absente_profil", ou);
          } else {
            var mid = e.materiel_id;
            if (!mid || !mats[mid]) return refus("coherence", "materiel_absent_profil", ou);
            if (L.charge === "paire" && mats[mid].genre !== "paire") return refus("coherence", "type_charge_incompatible", ou);
            if (mats[mid].genre === "seul" && !contient(L.materiel, OBJETS[mats[mid].m.objet])) return refus("coherence", "objet_incompatible", ou);
            if (!dansListe(e.charge_kg, charges(mid))) return refus("coherence", "charge_absente_profil", ou);
          }
          var m = e.methode;
          if (m) {
            if (e.mesure === "duree" && m.type !== "tenue_position") return refus("coherence", "methode_sur_duree", ou);
            if (m.type === "charge_baissee") {
              var ma = m.materiel_id_apres;
              if (!mats[ma]) return refus("coherence", "materiel_absent_profil", ou);
              if (L.charge === "paire" && mats[ma].genre !== "paire") return refus("coherence", "type_charge_incompatible", ou);
              if (mats[ma].genre === "seul" && !contient(L.materiel, OBJETS[mats[ma].m.objet])) return refus("coherence", "objet_incompatible", ou);
              if (!dansListe(m.charge_kg_apres, charges(ma))) return refus("coherence", "charge_absente_profil", ou);
              if (m.charge_kg_apres >= e.charge_kg) return refus("coherence", "charge_baissee_pas_plus_legere", ou);
              if (ma === e.materiel_id && !mats[ma].m.reglage_rapide) return refus("coherence", "meme_paire_sans_reglage_rapide", ou);
            }
          }
        }
        /* Fin de bloc : conflit de réglage. */
        var usages = {}, cibles = [], seuls = {};
        for (var k = 0; k < b.exercices.length; k++) {
          var x = b.exercices[k];
          if (x.materiel_id) {
            if (mats[x.materiel_id].genre === "paire") { (usages[x.materiel_id] = usages[x.materiel_id] || {})[x.charge_kg] = true; }
            else seuls[x.materiel_id] = true;
          }
          if (x.methode && x.methode.type === "charge_baissee") {
            var cible = x.methode.materiel_id_apres;
            if (mats[cible].genre === "paire") cibles.push({ id: cible, charge: x.methode.charge_kg_apres, k: k });
            else seuls[cible] = true;
          }
        }
        for (var u in usages) if (Object.keys(usages[u]).length > 1 && !mats[u].m.reglage_rapide) return refus("coherence", "conflit_reglage_bloc", { seance: s, bloc: bi });
        for (var sid in seuls) {
          var up = mats[sid].m.utilise_paire;
          if (up && (usages[up] || cibles.some(function (c) { return c.id === up; }))) return refus("coherence", "conflit_reglage_bloc", { seance: s, bloc: bi });
        }
        for (var c = 0; c < cibles.length; c++) {
          for (var k2 = 0; k2 < b.exercices.length; k2++) {
            var y = b.exercices[k2];
            if (k2 !== cibles[c].k && y.materiel_id === cibles[c].id && y.charge_kg !== cibles[c].charge) return refus("coherence", "conflit_reglage_bloc", { seance: s, bloc: bi });
          }
        }
      }
    }
    return null;
  }

  /* Vérification complète, dans l'ordre du contrat : modèle, puis règles appli,
     puis cohérence (programme seulement). Le premier refus est le résultat. */
  function verifierFichier(validateur, type, doc, contexte) {
    var r = validateur.valider(type, doc);
    if (!r.ok) {
      var e0 = r.erreurs[0];
      var rf = refus("schema", "modele", placeDepuisChemin(doc, e0.chemin, contexte && contexte.bibliotheque), e0.message);
      rf.champ = e0.chemin;
      return rf;
    }
    var a = reglesAppli(type, doc, contexte && contexte.bibliotheque);
    if (a) return a;
    if (type === "programme" && contexte) {
      var c = coherence(doc, contexte.bibliotheque, contexte.profils, contexte.jour);
      if (c) return c;
    }
    return { ok: true };
  }


  /* Retrouve séance, bloc et exercice à partir d'un chemin « /seances/0/blocs/3/exercices/0/… ». */
  function placeDepuisChemin(doc, chemin, bibliotheque) {
    var m = /^\/seances\/(\d+)(?:\/blocs\/(\d+)(?:\/exercices\/(\d+))?)?/.exec(chemin || "");
    if (!m || !doc || !Array.isArray(doc.seances)) return null;
    var s = doc.seances[+m[1]];
    if (!s || typeof s !== "object") return null;
    var place = { seance: { id: s.id || null, nom: s.nom || null } };
    if (m[2] !== undefined && Array.isArray(s.blocs) && s.blocs[+m[2]]) {
      place.bloc = +m[2];
      var b = s.blocs[+m[2]];
      if (m[3] !== undefined && Array.isArray(b.exercices) && b.exercices[+m[3]]) {
        var e = b.exercices[+m[3]];
        place.exercice = { id: e.id || null };
        if (bibliotheque && e.id) bibliotheque.exercices.forEach(function (x) { if (x.id === e.id) place.nom = x.nom; });
      }
    }
    return place;
  }

  /* Texte prêt à coller dans Coach, sous chaque refus (bouton « Copier pour Coach »). */
  function texteCoach(r, doc) {
    var lignes = ["Refus de l'appli ASCEND (version " + VERSION_APPLI + ")."];
    lignes.push("Programme : " + (doc && doc.id ? doc.id : "inconnu"));
    if (r.seance_id || r.seance_nom) lignes.push("Séance : " + (r.seance_nom || "?") + " (" + (r.seance_id || "?") + ")");
    if (r.bloc) lignes.push("Bloc : " + r.bloc);
    if (r.exercice_id) lignes.push("Exercice : " + r.exercice_id);
    lignes.push("Règle : " + r.code);
    if (r.champ) lignes.push("Champ : " + r.champ);
    if (r.detail) lignes.push("Détail : " + r.detail);
    lignes.push("Cause : " + r.cause);
    lignes.push("Correction demandée : " + r.correction);
    lignes.push("Renvoie le programme complet, corrigé, dans un bloc de code.");
    return lignes.join("\n");
  }

  /* Copie un texte. Jamais d'échec silencieux : en cas d'échec, le texte reste à sélectionner. */
  function copierTexte(texte, presse) {
    try {
      if (presse && typeof presse.writeText === "function") {
        return Promise.resolve(presse.writeText(texte)).then(function () {
          return { ok: true, message: "Copié. Colle-le dans Coach." };
        }, function () {
          return { ok: false, message: "Copie impossible. Sélectionne le texte, puis copie-le." };
        });
      }
    } catch (e) { /* passe au message */ }
    return Promise.resolve({ ok: false, message: "Copie impossible. Sélectionne le texte, puis copie-le." });
  }

  /* Date du jour à l'heure de l'iPhone, au format AAAA-MM-JJ. */
  function jourLocal(date) {
    var d = date || new Date();
    var m = d.getMonth() + 1, j = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (j < 10 ? "0" : "") + j;
  }

  /* ==========================================================
     REJEU DES TESTS DU CONTRAT (écran de vérification)
     ========================================================== */
  var NOMS_MODELES = ["bibliotheque", "profils", "programme", "bilan", "sauvegarde"];

  /* schemas : { nom: schéma } ; fichierTests : contenu de tests.json ; exercices : exercices.json */
  function rejouerTests(schemas, fichierTests, exercices) {
    var liste = NOMS_MODELES.map(function (n) { return schemas[n]; });
    var V = creerValidateur(liste);
    if (!V.ok) return { ok: false, total: 0, conformes: 0, ecarts: [], erreur: V };
    var contextes = { exercices: exercices, profils_exemple: fichierTests.contextes.profils_exemple };
    var ecarts = [], conformes = 0, tests = fichierTests.tests;
    for (var i = 0; i < tests.length; i++) {
      var tt = tests[i], obtenu, bon;
      try {
        var doc = appliquerPatch(schemas[tt.schema].examples[tt.base_exemple - 1], tt.operations);
        var ctx = null;
        if (tt.niveau === "coherence") {
          var c = tt.contexte;
          ctx = { bibliotheque: appliquerPatch(contextes[c.bibliotheque], c.operations_bibliotheque || []),
                  profils: appliquerPatch(contextes[c.profils], c.operations_profils || []),
                  jour: c.date_du_jour };
        }
        var r = verifierFichier(V, tt.schema, doc, ctx);
        if (tt.attendu === "valide") bon = r.ok;
        else if (tt.niveau === "schema") bon = !r.ok && r.niveau === "schema";
        else bon = !r.ok && r.code === tt.regle;
        obtenu = r.ok ? "valide" : (r.niveau === "schema" ? "refus du modèle" : r.code);
      } catch (e) {
        bon = false; obtenu = "erreur : " + (e && e.message);
      }
      if (bon) conformes++;
      else ecarts.push({ id: tt.id, description: tt.description, attendu: tt.attendu === "valide" ? "valide" : (tt.regle || "refus du modèle"), obtenu: obtenu });
    }
    return { ok: ecarts.length === 0, total: tests.length, conformes: conformes, ecarts: ecarts };
  }

  function texteResultat(r) {
    return r.conformes + " sur " + r.total;
  }



  /* ==========================================================
     MATÉRIEL ET BRAINGAIN
     Sans changer le contrat : tant que les BRAINGAIN ne sont pas confirmés,
     l'appli rend le profil indisponible ; la règle de disponibilité existante
     produit le refus.
     ========================================================== */
  var MESSAGES_MATERIEL = {
    braingain_non_confirmes: ["BRAINGAIN pas encore confirmés.", "Confirme-les dans « Mon matériel », puis réimporte."],
    aucune_charge: ["Aucune charge cochée.", "Coche au moins une charge testée, puis confirme."],
    charge_inconnue: ["Charge inconnue pour les BRAINGAIN.", "Coche seulement les charges de la liste."],
    deja_confirme: ["BRAINGAIN déjà confirmés.", "Rien à faire."],
    pas_confirme: ["BRAINGAIN pas encore confirmés.", "Confirme-les d'abord dans « Mon matériel »."],
    charge_presente: ["Cette charge est déjà dans ton matériel.", "Rien à faire."]
  };
  var MENTION_RETIREE = "Charge retirée : réglage défectueux";

  function aConfirmer(profil) {
    return (profil.paires || []).some(function (p) { return p.a_confirmer === true; });
  }

  /* Profils tels que l'appli les vérifie : un profil à confirmer, non confirmé, est indisponible. */
  function profilsEffectifs(etat) {
    var prof = copie(etat.materiel);
    var enAttente = [];
    prof.profils.forEach(function (p) {
      if (aConfirmer(p) && !etat.reglages.braingain_confirme) {
        p.disponible_a_partir_du = JAMAIS;
        enAttente.push(p.id);
      }
    });
    return { profils: prof, enAttente: enAttente };
  }

  /* Confirmation charge par charge. chargesCochees : liste des charges testées.
     Une charge non cochée est retirée. Disponibilité : le plus tard entre le 25/12/2026 et ce jour. */
  function confirmerBraingain(stockage, chargesCochees, jour) {
    var cochees = (chargesCochees || []).map(Number);
    var etat0 = stockage.lire();
    if (etat0 && etat0.reglages.braingain_confirme) return Promise.resolve(refusMateriel("deja_confirme"));
    if (cochees.length === 0) return Promise.resolve(refusMateriel("aucune_charge"));
    for (var i = 0; i < cochees.length; i++) if (!contient(CHARGES_BRAINGAIN, cochees[i])) return Promise.resolve(refusMateriel("charge_inconnue"));
    var retirees = CHARGES_BRAINGAIN.filter(function (c) { return !contient(cochees, c); });
    return stockage.modifier(function (etat) {
      etat.materiel.profils.forEach(function (p) {
        var touche = false;
        (p.paires || []).forEach(function (pa) {
          if (pa.id === ID_BRAINGAIN) {
            pa.charges_kg = CHARGES_BRAINGAIN.filter(function (c) { return contient(cochees, c); });
            delete pa.a_confirmer;
            touche = true;
          }
        });
        if (touche) {
          var base = p.disponible_a_partir_du || DATE_BRAINGAIN;
          p.disponible_a_partir_du = jour > base ? jour : base;
        }
      });
      etat.reglages.braingain_confirme = true;
    }).then(function (r) {
      if (!r.ok) return r;
      return { ok: true, retirees: retirees };
    });
  }

  function refusMateriel(code) {
    var m = MESSAGES_MATERIEL[code];
    return { ok: false, niveau: "materiel", code: code, cause: m[0], correction: m[1] };
  }

  /* « Remettre cette charge » : la charge revient, sa mention disparaît. */
  function remettreCharge(stockage, charge) {
    var c = Number(charge);
    var etat0 = stockage.lire();
    if (!etat0 || !etat0.reglages.braingain_confirme) return Promise.resolve(refusMateriel("pas_confirme"));
    if (!contient(CHARGES_BRAINGAIN, c)) return Promise.resolve(refusMateriel("charge_inconnue"));
    if (!chargesRetirees(etat0).some(function (x) { return x.charge_kg === c; })) return Promise.resolve(refusMateriel("charge_presente"));
    return stockage.modifier(function (etat) {
      etat.materiel.profils.forEach(function (p) {
        (p.paires || []).forEach(function (pa) {
          if (pa.id === ID_BRAINGAIN && !contient(pa.charges_kg, c)) {
            pa.charges_kg = CHARGES_BRAINGAIN.filter(function (x) { return x === c || contient(pa.charges_kg, x); });
          }
        });
      });
    }).then(function (r) { return r.ok ? { ok: true, remise: c } : r; });
  }

  /* Lignes à afficher dans « Mon matériel » pour les charges retirées. */
  function chargesRetirees(etat) {
    if (!etat.reglages.braingain_confirme) return [];
    var actuelles = null;
    etat.materiel.profils.forEach(function (p) {
      (p.paires || []).forEach(function (pa) { if (pa.id === ID_BRAINGAIN && actuelles === null) actuelles = pa.charges_kg; });
    });
    if (!actuelles) return [];
    return CHARGES_BRAINGAIN.filter(function (c) { return !contient(actuelles, c); }).map(function (c) {
      return { charge_kg: c, texte: String(c).replace(".", ",") + " kg — " + MENTION_RETIREE };
    });
  }

  /* Un programme a-t-il déjà des séances faites ? (séance de l'historique dont
     l'identifiant figure dans le programme, faite pendant sa semaine) */
  function aDesSeancesFaites(historique, programme) {
    var ids = programme.seances.map(function (s) { return s.id; });
    return (historique || []).some(function (h) {
      return contient(ids, h.seance_id) && semaineIso(new Date(h.date + "T12:00:00")) === programme.semaine;
    });
  }


  /* ==========================================================
     RECORDS ET PROPOSITIONS DE SUIVI
     - Deux records par exercice, par charge et par matériel : meilleur tour, meilleur total.
     - Quand la charge change, les records repartent de zéro ; les anciens restent (actif : false).
     - Battu : un tour dépasse le meilleur tour, ou le total dépasse le meilleur total.
       Un exercice compte 1 record battu au plus.
     - Premier record : créé par la première performance, compté à part (« Nouveau record »).
     - Record connu (Fitness Online) : l'appli garde le plus haut des deux.
     - Propositions, par couple séance + exercice ; Coach décide.
     ========================================================== */
  var RAISONS = {
    monter: "Tout fait, dernier tour au-dessus du prévu.",
    garder_pile: "Pile au prévu.",
    garder_rate: "Raté une semaine.",
    baisser: "Raté deux semaines de suite.",
    retirer: "Douleur : exercice retiré."
  };

  function somme(l) { var t = 0; for (var i = 0; i < l.length; i++) t += l[i]; return t; }
  function maxi(l) { var m = 0; for (var i = 0; i < l.length; i++) if (l[i] > m) m = l[i]; return m; }

  function cleRecord(id, charge, materiel) { return id + "|" + charge + "|" + (materiel || ""); }

  /* Record à battre : le plus haut entre le record de l'appli et le record connu. */
  function recordAvant(records, ex, recordConnu) {
    var cle = cleRecord(ex.id, ex.charge_kg, ex.materiel_id);
    var r = null;
    for (var i = 0; i < records.length; i++) if (cleRecord(records[i].id, records[i].charge_kg, records[i].materiel_id) === cle) r = records[i];
    var avant = {};
    var tour = Math.max(r && r.meilleur_tour ? r.meilleur_tour.valeur : 0, recordConnu && recordConnu.meilleur_tour ? recordConnu.meilleur_tour : 0);
    var total = Math.max(r && r.meilleur_total ? r.meilleur_total.valeur : 0, recordConnu && recordConnu.meilleur_total ? recordConnu.meilleur_total : 0);
    if (tour > 0) avant.meilleur_tour = tour;
    if (total > 0) avant.meilleur_total = total;
    return avant;
  }

  /* Calcule les drapeaux de records d'un exercice fait. */
  function evaluerExercice(ex, avant) {
    var out = copie(ex);
    out.record_avant = copie(avant);
    var tour = maxi(ex.realise), total = somme(ex.realise);
    var fait = !ex.retire && ex.realise.length > 0 && tour > 0;
    out.record_tour_battu = fait && "meilleur_tour" in avant && tour > avant.meilleur_tour;
    out.record_total_battu = fait && "meilleur_total" in avant && total > avant.meilleur_total;
    out.nouveau_record_tour = fait && !("meilleur_tour" in avant);
    out.nouveau_record_total = fait && !("meilleur_total" in avant);
    return out;
  }

  /* Met à jour la liste des records avec un exercice évalué (à la date de la séance). */
  function majRecords(records, ex, date) {
    if (ex.retire) return records;
    var tour = maxi(ex.realise), total = somme(ex.realise);
    if (tour <= 0) return records;
    var cle = cleRecord(ex.id, ex.charge_kg, ex.materiel_id);
    var r = null;
    records.forEach(function (x) {
      if (x.id === ex.id) {
        if (cleRecord(x.id, x.charge_kg, x.materiel_id) === cle) r = x;
        else x.actif = false; // autre charge : gardée, plus active
      }
    });
    if (!r) {
      r = { id: ex.id, charge_kg: ex.charge_kg, actif: true };
      if (ex.materiel_id) r.materiel_id = ex.materiel_id;
      records.push(r);
    }
    r.actif = true;
    var av = ex.record_avant || {};
    /* Le record connu (historique) devient la base s'il est plus haut. */
    if (av.meilleur_tour && (!r.meilleur_tour || r.meilleur_tour.valeur < av.meilleur_tour)) r.meilleur_tour = { valeur: av.meilleur_tour, origine: "historique" };
    if (av.meilleur_total && (!r.meilleur_total || r.meilleur_total.valeur < av.meilleur_total)) r.meilleur_total = { valeur: av.meilleur_total, origine: "historique" };
    if (!r.meilleur_tour || tour > r.meilleur_tour.valeur) r.meilleur_tour = { valeur: tour, date: date, origine: "appli" };
    if (!r.meilleur_total || total > r.meilleur_total.valeur) r.meilleur_total = { valeur: total, date: date, origine: "appli" };
    return records;
  }

  /* Raté : un tour sous le prévu. Au-dessus : tout fait et dernier tour au-dessus du prévu. */
  function bilanExercice(ex) {
    var rate = false, n = ex.prevu.length;
    for (var i = 0; i < n; i++) if ((ex.realise[i] || 0) < ex.prevu[i]) rate = true;
    if (ex.realise.length < n) rate = true;
    var dessus = !rate && (ex.realise[n - 1] > ex.prevu[n - 1]);
    return { rate: rate, dessus: dessus };
  }

  /* Proposition pour un couple séance + exercice. precedent : même couple, semaine d'avant (ou null). */
  function proposer(seanceId, ex, precedent) {
    var p;
    if (ex.retire) p = ["retirer", RAISONS.retirer];
    else {
      var b = bilanExercice(ex);
      if (b.rate) p = precedent && !precedent.retire && bilanExercice(precedent).rate ? ["baisser", RAISONS.baisser] : ["garder", RAISONS.garder_rate];
      else if (b.dessus) p = ["monter", RAISONS.monter];
      else p = ["garder", RAISONS.garder_pile];
    }
    return { seance_id: seanceId, id: ex.id, proposition: p[0], raison: p[1] };
  }


  /* Écart à la cible : somme des fois manquantes ou en trop, tour par tour. */
  function ecartCible(x) {
    var e = 0;
    for (var i = 0; i < x.prevu.length; i++) e += Math.abs((x.realise[i] || 0) - x.prevu[i]);
    return e;
  }

  /* Résultat de la semaine d'avant pour un exercice :
     1. le même couple séance + exercice ;
     2. sinon (séance renommée, semaine réorganisée), le même exercice à la même charge,
        dans n'importe quelle séance de la semaine d'avant ; s'il y figure plusieurs fois,
        le résultat le plus proche de sa cible.
     Semaine sautée : rien, le compte repart de zéro. */
  function resultatPrecedent(memeSeance, semaineAvant, ex) {
    var trouve = null;
    if (memeSeance) memeSeance.exercices.forEach(function (x) { if (x.id === ex.id) trouve = x; });
    if (trouve) return trouve;
    var candidats = [];
    semaineAvant.forEach(function (h) {
      h.exercices.forEach(function (x) { if (x.id === ex.id && x.charge_kg === ex.charge_kg && !x.retire) candidats.push(x); });
    });
    if (!candidats.length) return null;
    candidats.sort(function (a, b) { return ecartCible(a) - ecartCible(b); });
    return candidats[0];
  }

  /* Évalue une séance faite : drapeaux de records, compteurs, records mis à jour, propositions.
     seance : { seance_id, date, exercices: [{ id, charge_kg, materiel_id, prevu, realise, le_plus_possible, retire, … }] }
     programme : le programme de la séance (pour les records connus) ; bibliotheque : pour ne garder que les exercices.
     historique : séances précédentes (pour « raté deux semaines de suite »). */
  function evaluerSeance(seance, records, programme, bibliotheque, historique) {
    var cat = {};
    (bibliotheque ? bibliotheque.exercices : []).forEach(function (x) { cat[x.id] = x.categorie; });
    var connus = {};
    if (programme) programme.seances.forEach(function (s) {
      if (s.id !== seance.seance_id) return;
      s.blocs.forEach(function (b) { b.exercices.forEach(function (e) {
        if (e.record_connu) connus[cleRecord(e.id, e.charge_kg, e.materiel_id)] = e.record_connu;
      }); });
    });
    var nouveauxRecords = copie(records || []);
    var semainePrec = semaineIso(new Date(new Date(seance.date + "T12:00:00").getTime() - 7 * 86400000));
    var precedente = null, semaineAvant = [];
    (historique || []).forEach(function (h) {
      if (semaineIso(new Date(h.date + "T12:00:00")) !== semainePrec) return;
      semaineAvant.push(h);
      if (h.seance_id === seance.seance_id) precedente = h;
    });
    var out = copie(seance);
    out.exercices = [];
    var battus = 0, nouveaux = 0, propositions = [];
    seance.exercices.forEach(function (ex) {
      if (cat[ex.id] && cat[ex.id] !== "exercice") return; // ni échauffement, ni étirement
      var avant = recordAvant(nouveauxRecords, ex, connus[cleRecord(ex.id, ex.charge_kg, ex.materiel_id)]);
      var ev = evaluerExercice(ex, avant);
      if (ev.record_tour_battu || ev.record_total_battu) battus++;
      if (ev.nouveau_record_tour || ev.nouveau_record_total) nouveaux++;
      majRecords(nouveauxRecords, ev, seance.date);
      out.exercices.push(ev);
      propositions.push(proposer(seance.seance_id, ev, resultatPrecedent(precedente, semaineAvant, ex)));
    });
    out.records_battus = battus;
    out.nouveaux_records = nouveaux;
    return { seance: out, records: nouveauxRecords, propositions: propositions };
  }

  /* ==========================================================
     IMPORT D'UN PROGRAMME (copier-coller, ou fichier en secours)
     Un programme non conforme est refusé en entier : rien n'est enregistré.
     ========================================================== */
  var MESSAGES_IMPORT = {
    vide: ["Aucun texte à importer.", "Colle le bloc de Coach, puis réessaie."],
    illisible: ["Texte illisible : ce n'est pas un programme complet.", "Copie tout le bloc de Coach, puis recolle-le."],
    pas_un_programme: ["Ce texte n'est pas un programme.", "Colle le bloc programme de Coach."],
    bibliotheque_absente: ["Bibliothèque d'exercices introuvable.", "Vérifie ta connexion, puis réessaie."],
    fichier_illisible: ["Fichier illisible.", "Copie plutôt le bloc de Coach, puis colle-le."]
  };

  var QUESTION_REMPLACER = "Ce programme a déjà des séances faites. Remplacer quand même ?";

  function refusImport(code) {
    var m = MESSAGES_IMPORT[code];
    return { ok: false, niveau: "import", code: code, cause: m[0], correction: m[1], ou: null, detail: null };
  }

  /* Retire les clôtures de bloc de code (```json … ```) et les espaces autour. */
  function nettoyerTexte(texte) {
    var t = String(texte || "").replace(/^﻿/, "").trim();
    var m = /^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```\s*$/.exec(t);
    return m ? m[1].trim() : t;
  }

  /* Analyse un texte collé. Renvoie { ok, programme } ou un refus. */
  function lireProgramme(texte) {
    var t = nettoyerTexte(texte);
    if (!t) return refusImport("vide");
    var doc;
    try { doc = JSON.parse(t); } catch (e) { return refusImport("illisible"); }
    if (!doc || typeof doc !== "object" || Array.isArray(doc) || doc.type !== "programme") return refusImport("pas_un_programme");
    return { ok: true, programme: doc };
  }

  /* Vérifie puis enregistre. contexte : { validateur, bibliotheque, profils, jour, stockage } */
  function importerProgramme(texte, contexte) {
    var lu = lireProgramme(texte);
    if (!lu.ok) return Promise.resolve(lu);
    var doc = lu.programme;
    if (!contexte.bibliotheque) return Promise.resolve(refusImport("bibliotheque_absente"));
    var r = verifierFichier(contexte.validateur, "programme", doc,
      { bibliotheque: contexte.bibliotheque, profils: contexte.profils, jour: contexte.jour });
    if (!r.ok) {
      if (r.code === "profil_pas_disponible" && contexte.enAttente &&
          doc.seances.some(function (s) { return contient(contexte.enAttente, s.profil); })) {
        r.cause = MESSAGES_MATERIEL.braingain_non_confirmes[0];
        r.correction = MESSAGES_MATERIEL.braingain_non_confirmes[1];
        r.detail = null;
      }
      r.programme = doc;
      return Promise.resolve(r);
    }
    var etatAvant = contexte.stockage.lire();
    var ancien = etatAvant ? etatAvant.programmes.filter(function (p) { return p.id === doc.id; })[0] : null;
    if (ancien && !contexte.forcer && aDesSeancesFaites(etatAvant.historique, ancien)) {
      return Promise.resolve({ ok: false, niveau: "confirmation", code: "confirmation_requise",
        question: QUESTION_REMPLACER, programme: doc });
    }
    var remplace = false;
    return contexte.stockage.modifier(function (etat) {
      var i = etat.programmes.map(function (p) { return p.id; }).indexOf(doc.id);
      if (i === -1) etat.programmes.push(doc); else { etat.programmes[i] = doc; remplace = true; }
      etat.reglages.programme_actif = doc.id;
    }).then(function (m) {
      if (!m.ok) return m;
      return { ok: true, remplace: remplace, programme: doc,
               message: (remplace ? "Programme remplacé : " : "Programme importé : ") + doc.nom + "." };
    });
  }

  /* ==========================================================
     INTERFACE (aucun style ici : tout passe par les classes CSS)
     ========================================================== */
  var MESSAGES_ECRAN = {
    fichiers_introuvables: ["Fichiers du contrat introuvables.", "Vérifie ta connexion, puis relance la vérification."],
    verification_en_cours: "Vérification en cours…",
    verification_ok: "Tous les tests sont conformes.",
    verification_ko: "Des tests ne sont pas conformes."
  };

  function el(doc, tag, classe, texte) {
    var n = doc.createElement(tag);
    if (classe) n.className = classe;
    if (texte !== undefined && texte !== null) n.textContent = texte;
    return n;
  }

  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); }

  /* Affiche un refus : lieu, cause, correction, et le bouton « Copier pour Coach ». */
  function afficherRefus(doc, conteneur, r, fichier, presse) {
    vider(conteneur);
    var bloc = el(doc, "div", "refus");
    if (r.ou) bloc.appendChild(el(doc, "p", "refus-lieu", r.ou));
    if (r.detail) bloc.appendChild(el(doc, "p", "refus-detail", r.detail));
    bloc.appendChild(el(doc, "p", "refus-cause", r.cause));
    bloc.appendChild(el(doc, "p", "refus-correction", r.correction));
    var texte = texteCoach(r, fichier);
    var zone = el(doc, "textarea", "texte-coach");
    zone.readOnly = true; zone.value = texte;
    var bouton = el(doc, "button", "bouton bouton-principal", "Copier pour Coach");
    bouton.type = "button";
    var info = el(doc, "p", "info-copie");
    bouton.addEventListener("click", function () {
      return copierTexte(texte, presse).then(function (c) {
        info.textContent = c.message;
        if (!c.ok) { zone.focus(); zone.select(); }
        return c;
      });
    });
    bloc.appendChild(bouton);
    bloc.appendChild(info);
    bloc.appendChild(zone);
    conteneur.appendChild(bloc);
    return { bouton: bouton, zone: zone, info: info, texte: texte };
  }

  /* Démarre l'appli dans une fenêtre. deps : { fetch, idb, navigateur, presse, horloge } */
  function demarrer(win, deps) {
    deps = deps || {};
    var doc = win.document;
    var nav = deps.navigateur !== undefined ? deps.navigateur : win.navigator;
    var recuperer = deps.fetch || (win.fetch ? win.fetch.bind(win) : null);
    var presse = deps.presse !== undefined ? deps.presse : (nav && nav.clipboard ? nav.clipboard : null);
    var $ = function (id) { return doc.getElementById(id); };

    var vVersion = $("version-appli"); if (vVersion) vVersion.textContent = "Version " + VERSION_APPLI;

    var stockage = creerStockage({ idb: deps.idb !== undefined ? deps.idb : win.indexedDB, navigateur: nav, horloge: deps.horloge });
    var pret = stockage.charger().then(function (r) {
      var zoneEtat = $("etat-stockage"), zoneTaille = $("taille-stockage"), zoneProt = $("protection-stockage"), zoneAlertes = $("alertes");
      if (!r.ok) {
        if (zoneEtat) { zoneEtat.textContent = r.cause + " " + r.correction; zoneEtat.className = "reglage alerte"; }
        return r;
      }
      if (zoneEtat) { zoneEtat.textContent = r.nouveau ? "Premier lancement : données créées." : "Données chargées."; }
      if (zoneTaille) zoneTaille.textContent = texteTaille(stockage.tailleDonnees());
      return stockage.texteProtection().then(function (t) {
        if (zoneProt) zoneProt.textContent = t;
        return stockage.alertes();
      }).then(function (liste) {
        if (zoneAlertes) {
          vider(zoneAlertes);
          liste.forEach(function (a) { zoneAlertes.appendChild(el(doc, "p", "alerte", a.message)); });
        }
        return r;
      });
    });

    function charge(chemin) {
      return recuperer(chemin, { cache: "no-store" }).then(function (rep) {
        if (!rep.ok) throw new Error(chemin + " : " + rep.status);
        return rep.json();
      });
    }

    function lancerVerification() {
      var zone = $("resultat-verification"), ecarts = $("liste-ecarts");
      if (zone) { zone.textContent = MESSAGES_ECRAN.verification_en_cours; zone.className = "resultat"; }
      if (ecarts) vider(ecarts);
      var btv = $("lancer-verification"); if (btv) btv.disabled = true;
      var finV = function (r) { if (btv) btv.disabled = false; return r; };
      if (!recuperer) {
        if (zone) { zone.textContent = MESSAGES_ECRAN.fichiers_introuvables.join(" "); zone.className = "resultat resultat-ko"; }
        return Promise.resolve(finV({ ok: false }));
      }
      var schemas = {};
      return Promise.all(NOMS_MODELES.map(function (n) {
        return charge("contrat/" + n + ".schema.json").then(function (s) { schemas[n] = s; });
      }).concat([charge("contrat/tests.json"), charge("exercices.json")])).then(function (v) {
        var tests = v[NOMS_MODELES.length], exercices = v[NOMS_MODELES.length + 1];
        var r = rejouerTests(schemas, tests, exercices);
        if (r.erreur) {
          if (zone) { zone.textContent = r.erreur.cause + " " + r.erreur.correction; zone.className = "resultat resultat-ko"; }
          return finV(r);
        }
        if (zone) {
          zone.textContent = texteResultat(r) + ". " + (r.ok ? MESSAGES_ECRAN.verification_ok : MESSAGES_ECRAN.verification_ko);
          zone.className = "resultat " + (r.ok ? "resultat-ok" : "resultat-ko");
        }
        if (ecarts) r.ecarts.forEach(function (e) {
          ecarts.appendChild(el(doc, "li", "ecart", e.id + " — " + e.description + " Attendu : " + e.attendu + ". Obtenu : " + e.obtenu + "."));
        });
        return finV(r);
      }, function (e) {
        if (zone) { zone.textContent = MESSAGES_ECRAN.fichiers_introuvables.join(" "); zone.className = "resultat resultat-ko"; }
        return finV({ ok: false, erreur: String(e && e.message) });
      });
    }


    /* ---------- Import ---------- */
    var cacheContrat = null; // { validateur, bibliotheque, profilsDepart }
    function chargerContrat() {
      if (cacheContrat) return Promise.resolve(cacheContrat);
      var schemas = {};
      return Promise.all(NOMS_MODELES.map(function (n) {
        return charge("contrat/" + n + ".schema.json").then(function (sc) { schemas[n] = sc; });
      }).concat([charge("exercices.json")])).then(function (v) {
        var V = creerValidateur(NOMS_MODELES.map(function (n) { return schemas[n]; }));
        if (!V.ok) throw V;
        cacheContrat = { validateur: V, bibliotheque: v[NOMS_MODELES.length], profilsDepart: schemas.profils.examples[0] };
        return cacheContrat;
      });
    }

    function importer(forcer) {
      var zoneTexte = $("zone-import"), res = $("resultat-import"), bt = $("bouton-importer");
      if (res) vider(res);
      if (bt) bt.disabled = true;
      var fin = function (r) { if (bt) bt.disabled = false; return r; };
      var texte = zoneTexte ? zoneTexte.value : "";
      var lu = lireProgramme(texte);
      if (!lu.ok) { if (res) afficherRefus(doc, res, lu, null, presse); return Promise.resolve(fin(lu)); }
      return pret.then(function () {
        return chargerContrat();
      }).then(function (c) {
        var etat = stockage.lire();
        if (!etat) return refusImport("vide");
        var eff = profilsEffectifs(etat);
        return importerProgramme(texte, {
          validateur: c.validateur, bibliotheque: c.bibliotheque,
          profils: eff.profils, enAttente: eff.enAttente, forcer: forcer === true,
          jour: jourLocal(deps.horloge ? deps.horloge() : new Date()), stockage: stockage
        });
      }, function (e) {
        return e && e.code === "mot_cle_non_gere" ? e : refusImport("bibliotheque_absente");
      }).then(function (r) {
        if (res) {
          if (r.ok) {
            res.appendChild(el(doc, "p", "resultat resultat-ok", r.message));
            if (zoneTexte) zoneTexte.value = "";
            var zt = $("taille-stockage"); if (zt) zt.textContent = texteTaille(stockage.tailleDonnees());
          } else if (r.code === "confirmation_requise") {
            afficherQuestion(res, r.question);
          } else {
            afficherRefus(doc, res, r, r.programme || null, presse);
          }
        }
        return fin(r);
      });
    }

    /* Question avant de remplacer un programme qui a déjà des séances faites. */
    function afficherQuestion(res, question) {
      vider(res);
      var q = el(doc, "div", "question");
      q.appendChild(el(doc, "p", "question-texte", question));
      var oui = el(doc, "button", "bouton bouton-principal", "Remplacer");
      oui.type = "button";
      var non = el(doc, "button", "bouton bouton-secondaire", "Annuler");
      non.type = "button";
      oui.addEventListener("click", function () { return importer(true); });
      non.addEventListener("click", function () {
        vider(res);
        res.appendChild(el(doc, "p", "resultat", "Remplacement annulé. Rien n'a changé."));
      });
      q.appendChild(oui); q.appendChild(non);
      res.appendChild(q);
    }

    function lireFichier(fichier) {
      var zoneTexte = $("zone-import"), res = $("resultat-import");
      var lire = fichier && typeof fichier.text === "function" ? fichier.text() : Promise.reject(new Error("illisible"));
      return lire.then(function (t) {
        if (zoneTexte) zoneTexte.value = t;
        return importer();
      }, function () {
        var r = refusImport("fichier_illisible");
        if (res) afficherRefus(doc, res, r, null, presse);
        return r;
      });
    }

    var btImport = $("bouton-importer");
    if (btImport) btImport.addEventListener("click", function () { importer(); });
    var champFichier = $("fichier-import");
    if (champFichier) champFichier.addEventListener("change", function () {
      if (champFichier.files && champFichier.files[0]) lireFichier(champFichier.files[0]);
    });

    var bouton = $("lancer-verification");
    if (bouton) bouton.addEventListener("click", function () { lancerVerification(); });

    return { stockage: stockage, pret: pret, lancerVerification: lancerVerification, importer: importer, lireFichier: lireFichier };
  }

  return {
    VERSION_APPLI: VERSION_APPLI,
    VERSION_STOCKAGE: VERSION_STOCKAGE,
    NOM_BASE: NOM_BASE,
    MESSAGES: MESSAGES,
    ALERTES: ALERTES,
    PARTIES: PARTIES,
    SEUIL_QUOTA_LIBRE: SEUIL_QUOTA_LIBRE,
    etatInitial: etatInitial,
    semaineIso: semaineIso,
    texteTaille: texteTaille,
    texteProtection: texteProtection,
    octetsUtf8: octetsUtf8,
    creerStockage: creerStockage,
    MOTS_CLES_CONTROLES: MOTS_CLES_CONTROLES,
    creerValidateur: creerValidateur,
    appliquerPatch: appliquerPatch,
    formatValide: formatValide,
    REGLES: REGLES,
    MODELE: MODELE,
    reglesAppli: reglesAppli,
    coherence: coherence,
    verifierFichier: verifierFichier,
    jourLocal: jourLocal,
    texteCoach: texteCoach,
    copierTexte: copierTexte,
    rejouerTests: rejouerTests,
    texteResultat: texteResultat,
    afficherRefus: afficherRefus,
    demarrer: demarrer,
    remettreCharge: remettreCharge,
    RAISONS: RAISONS,
    evaluerSeance: evaluerSeance,
    bilanExercice: bilanExercice,
    PROFILS_DEPART: PROFILS_DEPART,
    CHARGES_BRAINGAIN: CHARGES_BRAINGAIN,
    MESSAGES_MATERIEL: MESSAGES_MATERIEL,
    QUESTION_REMPLACER: QUESTION_REMPLACER,
    profilsEffectifs: profilsEffectifs,
    confirmerBraingain: confirmerBraingain,
    chargesRetirees: chargesRetirees,
    aDesSeancesFaites: aDesSeancesFaites,
    MESSAGES_IMPORT: MESSAGES_IMPORT,
    nettoyerTexte: nettoyerTexte,
    lireProgramme: lireProgramme,
    importerProgramme: importerProgramme
  };
})();

if (typeof module !== "undefined" && module.exports) { module.exports = ASCEND; }

/* Démarrage automatique dans le navigateur (page marquée data-ascend="auto"). */
if (typeof window !== "undefined" && window.document && typeof module === "undefined") {
  window.addEventListener("DOMContentLoaded", function () {
    if (document.body && document.body.getAttribute("data-ascend") === "auto") window.ASCEND_APPLI = ASCEND.demarrer(window);
  });
}
