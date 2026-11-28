/* app.js — ASCEND, moteur.
   Version de l'appli : 3.6 (LOT 6 bis : cases sans zoom, rappel lundi-mercredi-vendredi, « Mon matériel » par objet).
   JavaScript pur, sans bibliothèque.
   Base IndexedDB « ascend » : l'adresse nbf88-atelier.github.io est partagée
   avec d'éventuels autres projets, qui utilisent d'autres noms de base. */

var ASCEND = (function () {
  "use strict";

  var VERSION_APPLI = "3.6";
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
             marquerSauvegarde: marquerSauvegarde, alertes: alertes, fermer: fermer,
             /* Données hors contrat (séance en cours…), dans le magasin meta. */
             lireCle: function (cle) { return ouvrir().then(function () { return lireMeta(cle); }); },
             ecrireCle: function (cle, valeur) { var o = {}; o[cle] = valeur; return ouvrir().then(function () { return ecrireMeta(o); }); } };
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
     SUIVI HORS SÉANCE (LOT 5) — « Aujourd'hui » : poids et sommeil.
     Pas de protéines (décision de Nicolas, 28/11, 18:28).
     Correction possible sur les 7 derniers jours.
     ========================================================== */
  var JOURS_CORRIGEABLES = 7;
  var NOMS_JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  var MESSAGES_SUIVI = {
    poids_format: "Entre un poids comme 70,5.",
    poids_decimale: "Une décimale au plus.",
    poids_bornes: "Poids entre 30 et 250 kg.",
    sommeil: "Sommeil entre 1 et 5.",
    jour: "Jour hors des 7 derniers jours."
  };

  /* Les 7 jours corrigeables, du plus récent au plus ancien : [{ date, libelle }]. */
  function joursCorrigeables(maintenant) {
    var l = [];
    for (var i = 0; i < JOURS_CORRIGEABLES; i++) {
      var d = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - i, 12);
      l.push({ date: jourLocal(d), libelle: i === 0 ? "Auj." : i === 1 ? "Hier" : NOMS_JOURS[d.getDay()] + " " + d.getDate() });
    }
    return l;
  }

  /* Poids saisi : vide → null ; « 70,5 » ou « 70.5 » → 70.5 ; une décimale au plus ; 30 à 250 kg. */
  function lirePoids(texte) {
    var t = String(texte === undefined || texte === null ? "" : texte).trim().replace(",", ".");
    if (t === "") return { ok: true, valeur: null };
    if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, message: MESSAGES_SUIVI.poids_format };
    if (/\.\d{2,}$/.test(t)) return { ok: false, message: MESSAGES_SUIVI.poids_decimale };
    var n = Number(t);
    if (n < 30 || n > 250) return { ok: false, message: MESSAGES_SUIVI.poids_bornes };
    return { ok: true, valeur: n };
  }

  /* Note un jour dans suivi_quotidien. valeurs : { pesee_kg: nombre|null, sommeil: 1..5|null }.
     null efface le champ ; un jour sans rien disparaît. Renvoie { ok } ou { ok:false, message }. */
  function noterJour(etat, date, valeurs, maintenant) {
    var permis = joursCorrigeables(maintenant).map(function (j) { return j.date; });
    if (!contient(permis, date)) return { ok: false, message: MESSAGES_SUIVI.jour };
    var s = valeurs.sommeil;
    if (s !== null && s !== undefined && !(s === 1 || s === 2 || s === 3 || s === 4 || s === 5)) return { ok: false, message: MESSAGES_SUIVI.sommeil };
    var lp = valeurs.pesee_kg === null || valeurs.pesee_kg === undefined ? { ok: true, valeur: null } : lirePoids(String(valeurs.pesee_kg));
    if (!lp.ok) return lp;
    var autres = etat.suivi_quotidien.filter(function (x) { return x.date !== date; });
    var ancien = etat.suivi_quotidien.filter(function (x) { return x.date === date; })[0] || { date: date };
    var ligne = { date: date };
    Object.keys(ancien).forEach(function (k) { if (k !== "date" && k !== "pesee_kg" && k !== "sommeil") ligne[k] = ancien[k]; }); // garde un champ venu d'une sauvegarde
    if (lp.valeur !== null) ligne.pesee_kg = lp.valeur;
    if (s !== null && s !== undefined) ligne.sommeil = s;
    if (Object.keys(ligne).length > 1) autres.push(ligne);
    autres.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    etat.suivi_quotidien = autres;
    return { ok: true, vide: Object.keys(ligne).length === 1 };
  }



  /* Lundi d'une semaine ISO « AAAA-Www », à midi (heure locale). */
  function lundiSemaine(semaine) {
    var a = Number(semaine.slice(0, 4)), n = Number(semaine.slice(6));
    var j4 = new Date(a, 0, 4, 12), decal = (j4.getDay() + 6) % 7;
    return new Date(a, 0, 4 - decal + (n - 1) * 7, 12);
  }
  function plusJours(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12); }
  /* « du 23 au 29/11 » ; à cheval sur deux mois : « du 30/11 au 6/12 ». */
  function texteSemaine(semaine) {
    var l = lundiSemaine(semaine), dmc = plusJours(l, 6);
    var m2 = (dmc.getMonth() + 1 < 10 ? "0" : "") + (dmc.getMonth() + 1);
    var debut = l.getMonth() === dmc.getMonth() ? String(l.getDate()) : l.getDate() + "/" + (l.getMonth() + 1 < 10 ? "0" : "") + (l.getMonth() + 1);
    return "du " + debut + " au " + dmc.getDate() + "/" + m2;
  }
  /* Date et heure locales avec fuseau : 2026-12-06T20:00:00+01:00. */
  function dateHeureLocale(d) {
    function z(n) { return (n < 10 ? "0" : "") + n; }
    var o = -d.getTimezoneOffset(), sg = o >= 0 ? "+" : "-"; o = Math.abs(o);
    return jourLocal(d) + "T" + z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds()) + sg + z(Math.floor(o / 60)) + ":" + z(o % 60);
  }
  function arrondi1(x) { return Math.round(x * 10) / 10; }

  /* ==========================================================
     BILAN DE LA SEMAINE (LOT 5, étape 5) — modèle « bilan » du contrat 1.1.
     Protéines non suivies : toujours { jours: [] } (décision de Nicolas, 18:28).
     ctx : { bibliotheque, maintenant, raisons: { seance_id: texte }, motLibre, mentions: { "date|seance_id": [..] } }
     ========================================================== */
  var PRIORITES = { epaules: ["epaules", "arriere_epaules"], bras: ["biceps", "triceps", "avant_bras"], poitrine: ["poitrine"],
                    dos: ["dos", "lombaires"], jambes: ["cuisses", "ischios", "fessiers", "mollets"], ventre: ["ventre", "obliques"] };
  var MESSAGES_BILAN = {
    pas_de_programme: ["Aucun programme importé.", "Importe un programme, puis recommence."]
  };
  /* Semaine sans son programme dans l'appli (décision de Nicolas, 28/11, 19:25). */
  var MENTION_SANS_PROGRAMME = "Pas de programme de la semaine dans l'appli : séances non suivies."; // commentaire, mot pour mot (prompt Coach, section 11)
  var ECRAN_SANS_PROGRAMME = "Pas de programme cette semaine : séances non suivies."; // écran, 10 mots au plus (décision du 28/11, 19:29)

  function moyenne(l) { return l.length ? l.reduce(function (t, x) { return t + x; }, 0) / l.length : null; }

  function calculerBilan(etat, semaine, ctx) {
    var lundi = lundiSemaine(semaine), du = jourLocal(lundi), au = jourLocal(plusJours(lundi, 6));
    var dans = function (d) { return d >= du && d <= au; };
    var prog = etat.programmes.filter(function (p) { return p.semaine === semaine; })[0];
    var sansProgramme = !prog;
    if (sansProgramme) { // le dernier programme importé : le programme actif, sinon le dernier de la liste
      prog = etat.programmes.filter(function (p) { return p.id === etat.reglages.programme_actif; })[0] || etat.programmes[etat.programmes.length - 1];
    }
    if (!prog) { var m = MESSAGES_BILAN.pas_de_programme; return { ok: false, code: "pas_de_programme", cause: m[0], correction: m[1] }; }
    var lib = {}; (ctx.bibliotheque ? ctx.bibliotheque.exercices : []).forEach(function (x) { lib[x.id] = x; });

    // Mesures : pesées, moyenne, évolution, tours, photo
    var exclues = ctx.exclues || []; // aperçu seulement : moyenne « hors pesée suspecte » sur l'écran
    var pesable = function (x) { return x.pesee_kg !== undefined && !contient(exclues, x.date); };
    var suivi = etat.suivi_quotidien.filter(function (x) { return dans(x.date); });
    var pesees = suivi.filter(pesable).map(function (x) { return { date: x.date, kg: x.pesee_kg }; });
    var moy = moyenne(pesees.map(function (x) { return x.kg; }));
    var lundiAvant = plusJours(lundi, -7), duA = jourLocal(lundiAvant), auA = jourLocal(plusJours(lundiAvant, 6));
    var moyAvant = moyenne(etat.suivi_quotidien.filter(function (x) { return x.date >= duA && x.date <= auA && pesable(x); }).map(function (x) { return x.pesee_kg; }));
    var evo = null, suspecte = null;
    if (moy !== null && moyAvant !== null) {
      evo = arrondi1((arrondi1(moy) - arrondi1(moyAvant)) / arrondi1(moyAvant) * 100);
      if (evo < -10 || evo > 10) {
        evo = null; // écart impossible en une semaine : non transmis ; l'écran signale la pesée suspecte
        suspecte = peseeSuspecte(etat.suivi_quotidien.filter(function (x) { return x.date >= duA && x.date <= au && pesable(x); }));
      }
      if (evo === 0) evo = 0; // pas de « -0 »
    }
    var mes = etat.mesures.filter(function (x) { return x.semaine === semaine; })[0] || {};
    var mesures = { pesees: pesees, poids_moyen_kg: moy === null ? null : arrondi1(moy), evolution_poids_pct: evo,
                    tour_taille_cm: mes.tour_taille_cm !== undefined ? mes.tour_taille_cm : null,
                    tour_bras_cm: mes.tour_bras_cm !== undefined ? mes.tour_bras_cm : null,
                    photo_faite: mes.photo_faite === true };
    var notes = suivi.filter(function (x) { return x.sommeil !== undefined; }).map(function (x) { return { date: x.date, note: x.sommeil }; });
    var sm = moyenne(notes.map(function (x) { return x.note; }));

    // Séances de la semaine, propositions (règles de suivi, avec l'historique d'avant chaque séance)
    var seances = etat.historique.filter(function (h) { return dans(h.date); });
    var propositions = [], cles = {};
    seances.forEach(function (sc) {
      var avant = etat.historique.filter(function (h) { return h !== sc && h.date < sc.date; });
      evaluerSeance(sc, etat.records, prog, ctx.bibliotheque, avant).propositions.forEach(function (p) {
        var k = p.seance_id + "|" + p.id;
        if (cles[k] !== undefined) propositions[cles[k]] = p; else { cles[k] = propositions.length; propositions.push(p); }
      });
    });
    var faites = seances.map(function (x) { return x.seance_id; });
    var manquees = sansProgramme ? [] : prog.seances.filter(function (x) { return !contient(faites, x.id); }).map(function (x) {
      var o = { seance_id: x.id }, r = ctx.raisons && ctx.raisons[x.id];
      if (r && String(r).trim()) o.raison = String(r).trim().slice(0, 120);
      return o;
    });

    // Volume : 1 par tour fait au muscle principal, 0,5 par muscle secondaire ; exercices seulement
    var vol = {}, ordre = [], parSeance = {};
    seances.forEach(function (sc, i) {
      sc.exercices.forEach(function (x) {
        var f = lib[x.id];
        if (!f || f.categorie !== "exercice") return;
        var n = (x.realise || []).length;
        if (!n) return;
        [[f.muscle_principal, 1]].concat((f.muscles_secondaires || []).map(function (mm) { return [mm, 0.5]; })).forEach(function (c) {
          if (vol[c[0]] === undefined) { vol[c[0]] = 0; ordre.push(c[0]); parSeance[c[0]] = {}; }
          vol[c[0]] += n * c[1];
          parSeance[c[0]][i] = (parSeance[c[0]][i] || 0) + n * c[1];
        });
      });
    });
    var volumeMuscle = ordre.map(function (mm) {
      return { muscle: mm, tours: vol[mm], seances: Object.keys(parSeance[mm]).filter(function (i) { return parSeance[mm][i] >= 1; }).length };
    });
    var volumePriorite = Object.keys(PRIORITES).map(function (pr) {
      var t = 0, nb = 0;
      PRIORITES[pr].forEach(function (mm) { if (vol[mm]) t += vol[mm]; });
      seances.forEach(function (sc, i) {
        var u = 0; PRIORITES[pr].forEach(function (mm) { if (parSeance[mm] && parSeance[mm][i]) u += parSeance[mm][i]; });
        if (u >= 1) nb++;
      });
      return { priorite: pr, tours: t, seances: nb };
    });

    // Douleurs
    var douleurs = [];
    seances.forEach(function (sc) { sc.exercices.forEach(function (x) {
      if (x.douleur_zone) douleurs.push({ date: sc.date, seance_id: sc.seance_id, id: x.id, zone: x.douleur_zone });
    }); });

    // Commentaire : mentions des séances (dans l'ordre), puis le mot libre
    var mentions = sansProgramme ? [MENTION_SANS_PROGRAMME] : []; // toujours en tête
    seances.forEach(function (sc) {
      var l = ctx.mentions && ctx.mentions[sc.date + "|" + sc.seance_id];
      if (l && l.length) mentions = mentions.concat(l);
      else if (sc.terminee === false) mentions.push("Séance arrêtée."); // mentions perdues (restauration) : repli
    });
    var com = composerCommentaire(mentions, ctx.motLibre || "");

    var bilan = {
      contrat: "ascend", type: "bilan", version: "1.1",
      semaine: semaine, du: du, au: au, genere_le: dateHeureLocale(ctx.maintenant || new Date()),
      programme_id: prog.id,
      phase: { nom: prog.phase.nom, semaine_numero: prog.phase.semaine_numero, semaines_total: prog.phase.semaines_total, decharge: prog.phase.decharge },
      materiel: copie(etat.materiel),
      mesures: mesures,
      proteines: { jours: [] },
      sommeil: { jours: notes, moyenne: sm === null ? null : arrondi1(sm) },
      seances: copie(seances),
      seances_manquees: manquees,
      volume_par_muscle: volumeMuscle,
      volume_par_priorite: volumePriorite,
      propositions_suivi: propositions,
      douleurs: douleurs
    };
    if (com.texte) bilan.commentaire = com.texte;
    return { ok: true, bilan: bilan, commentaire: com, mentions: mentions, suspecte: suspecte, sansProgramme: sansProgramme };
  }

  /* Pesée suspecte : sur les deux semaines, celle qui s'écarte le plus de la médiane ; à égalité, la plus récente. */
  function peseeSuspecte(lignes) {
    var v = lignes.map(function (x) { return x.pesee_kg; }).sort(function (a, b) { return a - b; });
    var n = v.length, med = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
    var pire = null;
    // à égalité (deux pesées seulement), la plus récente : c'est elle qui fait l'écart de la semaine
    lignes.forEach(function (x) {
      var dx = Math.abs(x.pesee_kg - med), dp = pire ? Math.abs(pire.pesee_kg - med) : -1;
      if (!pire || dx > dp || (dx === dp && x.date > pire.date)) pire = x;
    });
    return pire ? { date: pire.date, kg: pire.pesee_kg } : null;
  }
  function texteExclue(date) { var d = date.split("-"); return "Pesée du " + d[2] + "/" + d[1] + " exclue : erreur de saisie."; }
  /* « Envoyer sans cette pesée » : le poids de ce jour est effacé (le sommeil reste). */
  function effacerPesee(etat, date) {
    etat.suivi_quotidien = etat.suivi_quotidien.map(function (x) {
      if (x.date !== date) return x;
      var y = copie(x); delete y.pesee_kg; return y;
    }).filter(function (x) { return Object.keys(x).length > 1; });
  }
  function texteSuspecte(date) { var d = date.split("-"); return "Pesée suspecte le " + d[2] + "/" + d[1] + ". Vérifie-la dans Aujourd'hui."; }

  /* Résumé du bilan, 5 lignes. */
  function resumeBilan(b, horsSuspecte) {
    function n(x) { return String(x).replace(".", ","); }
    var m = b.mesures, l = [];
    var evo = m.evolution_poids_pct === null ? null : (m.evolution_poids_pct > 0 ? "+" : "") + n(m.evolution_poids_pct) + " %";
    var entre = horsSuspecte ? (evo ? " (" + evo + ", hors pesée suspecte)." : " (hors pesée suspecte).") : (evo ? " (" + evo + ")." : ".");
    l.push(m.poids_moyen_kg === null ? "Poids moyen : pas de pesée." : "Poids moyen : " + n(m.poids_moyen_kg) + " kg" + entre);
    l.push(b.sommeil.moyenne === null ? "Sommeil : pas de note." : "Sommeil : " + n(b.sommeil.moyenne) + " sur 5.");
    l.push("Séances : " + b.seances.length + (b.seances.length > 1 ? " faites, " : " faite, ") + b.seances_manquees.length + (b.seances_manquees.length > 1 ? " manquées." : " manquée."));
    var c = { monter: 0, garder: 0, baisser: 0, retirer: 0 };
    b.propositions_suivi.forEach(function (p) { c[p.proposition]++; });
    var parts = Object.keys(c).filter(function (k) { return c[k]; }).map(function (k) { return c[k] + " " + k; });
    l.push(parts.length ? "Propositions : " + parts.join(", ") + "." : "Propositions : aucune.");
    l.push(b.douleurs.length ? "Douleurs : " + b.douleurs.length + "." : "Douleurs : aucune.");
    return l;
  }


  /* ==========================================================
     SAUVEGARDE (LOT 5, étape 7) — modèle « sauvegarde » du contrat 1.1.
     Hors contrat, non sauvegardés : séance en cours, mentions des séances,
     brouillons du bilan, pesées exclues, journaux internes.
     ========================================================== */
  function construireSauvegarde(etat, maintenant) {
    var s = { contrat: "ascend", type: "sauvegarde", version: "1.1",
              exporte_le: dateHeureLocale(maintenant), version_appli: VERSION_APPLI };
    PARTIES.forEach(function (k) { s[k] = copie(etat[k]); });
    return s;
  }

  /* Restauration : lecture d'un fichier de sauvegarde (texte), avant vérification. */
  var MESSAGES_RESTAURATION = {
    illisible: ["Fichier illisible.", "Choisis un fichier ascend-sauvegarde."],
    pas_sauvegarde: ["Ce fichier n'est pas une sauvegarde.", "Choisis un fichier ascend-sauvegarde."],
    non_confirme: ["Remplacement non confirmé.", "Tape REMPLACER pour confirmer."]
  };
  function refusRestauration(code) {
    var m = MESSAGES_RESTAURATION[code];
    return { ok: false, niveau: "restauration", code: code, cause: m[0], correction: m[1] };
  }
  function lireSauvegarde(texte) {
    var d;
    try { d = JSON.parse(nettoyerTexte(String(texte || ""))); } catch (e) { return refusRestauration("illisible"); }
    if (!d || typeof d !== "object" || d.type !== "sauvegarde") return refusRestauration("pas_sauvegarde");
    return { ok: true, doc: d };
  }
  /* Résumé avant « REMPLACER ». */
  function resumeSauvegarde(d) {
    var e = String(d.exporte_le).slice(0, 10).split("-");
    return ["Sauvegarde du " + e[2] + "/" + e[1] + "/" + e[0] + ", appli " + d.version_appli + ".",
            "Séances : " + d.historique.length + ". Jours de suivi : " + d.suivi_quotidien.length + ".",
            "Programmes : " + d.programmes.length + ". Records : " + d.records.length + "."];
  }

  function nomSauvegarde(maintenant) { return "ascend-sauvegarde-" + jourLocal(maintenant) + ".json"; }
  function texteDerniereSauvegarde(iso) {
    if (!iso) return "Dernière sauvegarde : jamais.";
    var d = new Date(iso), j = d.getDate(), m = d.getMonth() + 1;
    return "Dernière sauvegarde : le " + (j < 10 ? "0" : "") + j + "/" + (m < 10 ? "0" : "") + m + ".";
  }

  /* « Mesures » hebdomadaires : tour de taille, tour de bras, photo prise oui / non.
     Semaine ISO en cours, ou la précédente (pour un bilan fait le lundi). La photo reste dans Photos. */
  var MESURES_BORNES = { taille: [40, 200], bras: [15, 70] };
  var MESSAGES_MESURES = {
    format: "Entre une mesure comme 84,5.",
    decimale: "Une décimale au plus.",
    taille: "Tour de taille entre 40 et 200 cm.",
    bras: "Tour de bras entre 15 et 70 cm.",
    semaine: "Semaine hors de cette semaine ou la précédente."
  };

  function semainesMesures(maintenant) {
    var avant = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - 7, 12);
    return [{ semaine: semaineIso(maintenant), libelle: "Cette semaine" }, { semaine: semaineIso(avant), libelle: "Semaine dernière" }];
  }

  function lireMesure(texte, quoi) {
    var t = String(texte === undefined || texte === null ? "" : texte).trim().replace(",", ".");
    if (t === "") return { ok: true, valeur: null };
    if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, message: MESSAGES_MESURES.format };
    if (/\.\d{2,}$/.test(t)) return { ok: false, message: MESSAGES_MESURES.decimale };
    var n = Number(t), b = MESURES_BORNES[quoi];
    if (n < b[0] || n > b[1]) return { ok: false, message: MESSAGES_MESURES[quoi] };
    return { ok: true, valeur: n };
  }

  /* valeurs : { taille: nombre|null, bras: nombre|null, photo: booléen }.
     Rien de mesuré et pas de photo : la semaine disparaît. */
  function noterMesures(etat, semaine, valeurs, maintenant) {
    if (!contient(semainesMesures(maintenant).map(function (x) { return x.semaine; }), semaine)) return { ok: false, message: MESSAGES_MESURES.semaine };
    var lt = valeurs.taille === null || valeurs.taille === undefined ? { ok: true, valeur: null } : lireMesure(String(valeurs.taille), "taille");
    if (!lt.ok) return lt;
    var lb = valeurs.bras === null || valeurs.bras === undefined ? { ok: true, valeur: null } : lireMesure(String(valeurs.bras), "bras");
    if (!lb.ok) return lb;
    var ligne = { semaine: semaine, photo_faite: valeurs.photo === true };
    if (lt.valeur !== null) ligne.tour_taille_cm = lt.valeur;
    if (lb.valeur !== null) ligne.tour_bras_cm = lb.valeur;
    var autres = etat.mesures.filter(function (x) { return x.semaine !== semaine; });
    var vide = lt.valeur === null && lb.valeur === null && !ligne.photo_faite;
    if (!vide) autres.push(ligne);
    autres.sort(function (a, b) { return a.semaine < b.semaine ? -1 : a.semaine > b.semaine ? 1 : 0; });
    etat.mesures = autres;
    return { ok: true, vide: vide };
  }

  /* Rappel discret : vrai si rien n'est noté aujourd'hui (ni poids, ni sommeil). */
  var TEXTE_RAPPEL = "Rien noté aujourd'hui.";
  /* Pesée et sommeil : lundi, mercredi, vendredi (décision du 28/11, 21:39). Saisie possible les autres jours, sans rappel. */
  var JOURS_RAPPEL = [1, 3, 5];
  function rappelSuivi(etat, maintenant) {
    if (!contient(JOURS_RAPPEL, maintenant.getDay())) return false;
    var l = ligneDuJour(etat, jourLocal(maintenant));
    return !l || (l.pesee_kg === undefined && l.sommeil === undefined);
  }

  function ligneDuJour(etat, date) {
    return etat.suivi_quotidien.filter(function (x) { return x.date === date; })[0] || null;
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


  /* « Mon matériel » : une ligne par profil. */
  function texteProfil(p, etat, jour) {
    if (aConfirmer(p) && !etat.reglages.braingain_confirme) return p.nom + " : BRAINGAIN à confirmer.";
    if (p.disponible_a_partir_du && p.disponible_a_partir_du > jour) {
      var d = p.disponible_a_partir_du.split("-");
      return p.nom + " : à partir du " + d[2] + "/" + d[1] + ".";
    }
    return p.nom + " : disponible.";
  }
  function texteKg(c) { return String(c).replace(".", ",") + " kg"; }


  /* ==========================================================
     INVENTAIRE (LOT 6 bis) — « Mon matériel » par objet et par lieu.
     L'appli reconstruit les profils du contrat (maison_actuel, maison_noel, parents)
     à partir des coches. Contrat et profils inchangés pour Coach.
     ========================================================== */
  var POSITIONS_BANC = [["droit", "Droit 90°"], ["plat", "Plat"], ["incline_30", "Incliné 30°"], ["incline_45", "Incliné 45°"]];
  var LIEUX_MATERIEL = [["maison", "Maison", "maison_actuel"], ["parents", "Chez mes parents", "parents"]];
  function objetsDepart() {
    var m = PROFILS_DEPART.profils.filter(function (p) { return p.id === "maison_noel"; })[0];
    var o = {};
    m.paires.forEach(function (x) { o[x.id] = x; });
    m.poids_seuls.forEach(function (x) { o[x.id] = x; });
    return o;
  }
  var OBJETS_MATERIEL = [ // ordre d'affichage
    { id: "halteres_vis", nom: "Haltères à vis", genre: "paire" },
    { id: "banc", nom: "Banc", genre: "banc" },
    { id: ID_BRAINGAIN, nom: "Haltères BRAINGAIN", genre: "paire", lieux: ["maison"] },
    { id: "haltere_assemble", nom: "Haltère assemblé 12,5 kg", genre: "seul", requiert: "halteres_vis" },
    { id: "kettlebell_12", nom: "Kettlebell 12 kg", genre: "seul" },
    { id: "tapis", nom: "Tapis", genre: "drapeau" },
    { id: "mur", nom: "Mur libre", genre: "drapeau" }
  ];
  function profilDuLieu(etat, lieu) {
    var id = lieu === "maison" ? "maison_actuel" : "parents";
    return etat.materiel.profils.filter(function (p) { return p.id === id; })[0];
  }
  function profilNoel(etat) { return etat.materiel.profils.filter(function (p) { return p.id === "maison_noel"; })[0]; }

  /* Ce que l'écran affiche : { objet: { a, charges?, positions?, braingain? } } pour un lieu. */
  function inventaire(etat, lieu) {
    var p = profilDuLieu(etat, lieu), inv = {};
    var paire = function (id) { return (p.paires || []).filter(function (x) { return x.id === id; })[0]; };
    var seul = function (id) { return (p.poids_seuls || []).filter(function (x) { return x.id === id; })[0]; };
    inv.halteres_vis = paire("halteres_vis") ? { a: true, charges: paire("halteres_vis").charges_kg.slice() } : { a: false };
    inv.haltere_assemble = { a: !!seul("haltere_assemble") };
    inv.kettlebell_12 = { a: !!seul("kettlebell_12") };
    if (lieu === "maison") {
      var n = profilNoel(etat), bg = n ? (n.paires || []).filter(function (x) { return x.id === ID_BRAINGAIN; })[0] : null;
      inv[ID_BRAINGAIN] = !bg ? { a: false, etat: "absent" }
        : bg.a_confirmer ? { a: false, etat: "a_confirmer" }
        : { a: true, etat: "confirme", charges: bg.charges_kg.slice() };
    }
    inv.banc = { a: (p.banc || []).length > 0, positions: (p.banc || []).slice() };
    inv.tapis = { a: p.tapis === true };
    inv.mur = { a: p.mur === true };
    return inv;
  }

  /* Reconstruit un profil à partir de l'inventaire d'un lieu (objets connus seulement). */
  function construireProfil(base, inv, avecBraingain) {
    var D = objetsDepart(), p = copie(base);
    p.paires = []; p.poids_seuls = [];
    if (avecBraingain) p.paires.push(avecBraingain);
    if (inv.halteres_vis.a) { var v = copie(D.halteres_vis); v.charges_kg = inv.halteres_vis.charges.slice().sort(function (a, b) { return a - b; }); p.paires.push(v); }
    if (inv.haltere_assemble.a && inv.halteres_vis.a) p.poids_seuls.push(copie(D.haltere_assemble));
    if (inv.kettlebell_12.a) p.poids_seuls.push(copie(D.kettlebell_12));
    p.banc = inv.banc.a ? POSITIONS_BANC.map(function (x) { return x[0]; }).filter(function (x) { return contient(inv.banc.positions, x); }) : [];
    p.tapis = !!inv.tapis.a; p.mur = !!inv.mur.a;
    return p;
  }

  var MESSAGES_INVENTAIRE = {
    braingain_date: "Possible à partir du 25/12.",
    une_charge: "Garde au moins une charge, ou décoche l'objet.",
    une_position: "Garde au moins une position, ou décoche le banc.",
    assemble: "Il faut les haltères à vis pour l'assembler."
  };

  /* Applique un changement : { lieu, objet, action: "objet"|"charge"|"position", valeur }.
     Renvoie { ok } ou { ok:false, message }. jour : AAAA-MM-JJ. */
  function changerMateriel(etat, ch, jour) {
    var inv = inventaire(etat, ch.lieu), D = objetsDepart(), o = inv[ch.objet];
    if (!o) return { ok: false, message: "Objet inconnu." };
    var bg = null; // paire BRAINGAIN de maison_noel après changement
    if (ch.lieu === "maison") {
      var n0 = profilNoel(etat);
      bg = n0 ? copie((n0.paires || []).filter(function (x) { return x.id === ID_BRAINGAIN; })[0] || null) : null;
    }
    if (ch.action === "objet") {
      if (ch.objet === ID_BRAINGAIN) {
        if (jour < DATE_BRAINGAIN) return { ok: false, message: MESSAGES_INVENTAIRE.braingain_date };
        if (o.a) { bg = null; etat.reglages.braingain_confirme = false; } // décoché : retiré
        else { bg = copie(D[ID_BRAINGAIN]); bg.a_confirmer = true; etat.reglages.braingain_confirme = false; } // à tester
      } else {
        if (ch.objet === "haltere_assemble" && !o.a && !inv.halteres_vis.a) return { ok: false, message: MESSAGES_INVENTAIRE.assemble };
        o.a = !o.a;
        if (ch.objet === "halteres_vis") { if (o.a) o.charges = D.halteres_vis.charges_kg.slice(); else inv.haltere_assemble.a = false; }
        if (ch.objet === "banc" && o.a) o.positions = POSITIONS_BANC.map(function (x) { return x[0]; });
      }
    } else if (ch.action === "charge") {
      var c = Number(ch.valeur);
      if (ch.objet === ID_BRAINGAIN) {
        if (!bg || bg.a_confirmer) return { ok: false, message: "Confirme d'abord les BRAINGAIN." };
        if (contient(bg.charges_kg, c)) { if (bg.charges_kg.length === 1) return { ok: false, message: MESSAGES_INVENTAIRE.une_charge }; bg.charges_kg = bg.charges_kg.filter(function (x) { return x !== c; }); }
        else bg.charges_kg = CHARGES_BRAINGAIN.filter(function (x) { return x === c || contient(bg.charges_kg, x); });
      } else {
        if (!o.a) return { ok: false, message: "Coche d'abord l'objet." };
        if (contient(o.charges, c)) { if (o.charges.length === 1) return { ok: false, message: MESSAGES_INVENTAIRE.une_charge }; o.charges = o.charges.filter(function (x) { return x !== c; }); }
        else o.charges.push(c);
      }
    } else if (ch.action === "position") {
      if (!inv.banc.a) return { ok: false, message: "Coche d'abord le banc." };
      if (contient(inv.banc.positions, ch.valeur)) { if (inv.banc.positions.length === 1) return { ok: false, message: MESSAGES_INVENTAIRE.une_position }; inv.banc.positions = inv.banc.positions.filter(function (x) { return x !== ch.valeur; }); }
      else inv.banc.positions.push(ch.valeur);
    } else return { ok: false, message: "Changement inconnu." };
    // reconstruit les profils du lieu
    etat.materiel.profils = etat.materiel.profils.map(function (p) {
      if (ch.lieu === "maison" && p.id === "maison_actuel") return construireProfil(p, inv, null);
      if (ch.lieu === "maison" && p.id === "maison_noel") return construireProfil(p, inv, bg);
      if (ch.lieu === "parents" && p.id === "parents") return construireProfil(p, inv, null);
      return p;
    });
    return { ok: true };
  }

  /* Texte « Copier pour Coach » : la liste à jour, puis les profils du contrat. */
  function texteMateriel(etat, jour) {
    function kg(l) { return l.map(function (x) { return String(x).replace(".", ","); }).join(" / ") + " kg"; }
    var d = jour.split("-"), lignes = ["Matériel changé le " + d[2] + "/" + d[1] + ". Liste à jour :"];
    LIEUX_MATERIEL.forEach(function (L) {
      var inv = inventaire(etat, L[0]), l = [];
      OBJETS_MATERIEL.forEach(function (o) {
        var x = inv[o.id]; if (!x) return;
        if (o.id === ID_BRAINGAIN) { l.push(x.etat === "confirme" ? o.nom + " (" + kg(x.charges) + ")" : x.etat === "a_confirmer" ? o.nom + " : à confirmer (dès le 25/12)" : null); return; }
        if (!x.a) return;
        if (o.id === "halteres_vis") l.push(o.nom + " (" + kg(x.charges) + ")");
        else if (o.id === "banc") l.push("Banc : " + POSITIONS_BANC.filter(function (b) { return contient(x.positions, b[0]); }).map(function (b) { return b[1].toLowerCase(); }).join(", "));
        else l.push(o.nom);
      });
      lignes.push("- " + L[1] + " : " + (l.filter(Boolean).join(" ; ") || "rien") + ".");
    });
    lignes.push("", "Profils (contrat ascend, type profils) :", JSON.stringify(etat.materiel, null, 2));
    return lignes.join("\n");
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

  /* Incomplet : moins de tours faits que prévus (exercice passé, ou séance arrêtée).
     Il compte pour le record de tour, jamais pour le total ni pour les propositions. */
  function incomplet(ex) { return ex.realise.length < ex.prevu.length; }

  /* Calcule les drapeaux de records d'un exercice fait. */
  function evaluerExercice(ex, avant) {
    var out = copie(ex);
    out.record_avant = copie(avant);
    var tour = maxi(ex.realise), total = somme(ex.realise);
    var fait = !ex.retire && ex.realise.length > 0 && tour > 0;
    var complet = fait && !incomplet(ex);
    out.record_tour_battu = fait && "meilleur_tour" in avant && tour > avant.meilleur_tour;
    out.record_total_battu = complet && "meilleur_total" in avant && total > avant.meilleur_total;
    out.nouveau_record_tour = fait && !("meilleur_tour" in avant);
    out.nouveau_record_total = complet && !("meilleur_total" in avant);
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
    if (!incomplet(ex) && (!r.meilleur_total || total > r.meilleur_total.valeur)) r.meilleur_total = { valeur: total, date: date, origine: "appli" };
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
      if (b.rate) p = precedent && !precedent.retire && !incomplet(precedent) && bilanExercice(precedent).rate ? ["baisser", RAISONS.baisser] : ["garder", RAISONS.garder_rate];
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
      h.exercices.forEach(function (x) { if (x.id === ex.id && x.charge_kg === ex.charge_kg && !x.retire && !incomplet(x)) candidats.push(x); });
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
      if (ex.retire || !incomplet(ex)) propositions.push(proposer(seance.seance_id, ev, resultatPrecedent(precedente, semaineAvant, ex)));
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
     DÉROULÉ D'UNE SÉANCE (LOT 4)
     Une action par écran : début, réglage, exercice (un écran par tour), repos, fin.
     Repos à 0 s : pas d'écran. Le réglage du bloc suivant s'affiche pendant le repos
     qui le précède ; sans repos avant (premier bloc, ou repos à 0), il a son propre écran.
     ========================================================== */
  function construireDeroule(programme, seanceId, bibliotheque) {
    var seance = null;
    programme.seances.forEach(function (s) { if (s.id === seanceId) seance = s; });
    if (!seance) return { ok: false, code: "seance_inconnue" };
    var B = {};
    (bibliotheque ? bibliotheque.exercices : []).forEach(function (x) { B[x.id] = x; });
    var etapes = [];
    etapes.push({ type: "debut", programme_id: programme.id, seance_id: seance.id, nom: seance.nom,
      intention: seance.intention, but_records: seance.but_records, ce_qui_change: seance.ce_qui_change || [],
      rappels: seance.rappels || [], decharge: programme.phase.decharge === true,
      duree_estimee_min: seance.duree_estimee_min, profil: seance.profil,
      modifies: [] });
    var blocs = seance.blocs;
    for (var bi = 0; bi < blocs.length; bi++) {
      var b = blocs[bi];
      var reposAvant = bi > 0 ? blocs[bi - 1].repos_avant_bloc_suivant_s : 0;
      if (b.reglage && b.reglage.length && reposAvant <= 0) {
        etapes.push({ type: "reglage", bloc: bi + 1, consignes: b.reglage.slice() });
      }
      for (var t = 1; t <= b.tours; t++) {
        for (var ei = 0; ei < b.exercices.length; ei++) {
          var e = b.exercices[ei], L = B[e.id] || {};
          var lpp = e.le_plus_possible === "tous_les_tours" || (e.le_plus_possible === "dernier_tour" && t === b.tours);
          var cible = Array.isArray(e.cible) ? e.cible[t - 1] : e.cible;
          var etape = { type: "exercice", bloc: bi + 1, type_bloc: b.type, tour: t, tours: b.tours,
            position: ei + 1, nombre: b.exercices.length, id: e.id, nom: L.nom || e.id,
            mesure: e.mesure, cible: cible, le_plus_possible: lpp, charge_kg: e.charge_kg,
            materiel_id: e.materiel_id || null, cotes: L.cotes || 1, consignes: L.consignes || [],
            record_connu: e.record_connu || null, change: e.change === true, note_change: e.note_change || null };
          if (e.methode && (e.methode.tours === "tous_les_tours" || t === b.tours)) etape.methode = copie(e.methode);
          etapes.push(etape);
          /* Écrans de méthode, juste après l'effort du tour (sans pause, sauf la pause courte). */
          if (etape.methode) {
            var m = etape.methode, base = { bloc: bi + 1, tour: t, tours: b.tours, id: e.id, nom: L.nom || e.id, cotes: L.cotes || 1, cible_tour: cible };
            if (m.type === "charge_baissee") {
              etapes.push(Object.assign({ type: "methode", methode: "charge_baissee", charge_kg: m.charge_kg_apres,
                materiel_id: m.materiel_id_apres, cible_apres: m.cible_apres, reprise: 1 }, base));
            } else if (m.type === "pause_courte") {
              for (var rp = 1; rp <= m.reprises; rp++) {
                etapes.push(Object.assign({ type: "methode", methode: "pause", duree_s: m.pause_s, reprise: rp, reprises: m.reprises }, base));
                etapes.push(Object.assign({ type: "methode", methode: "reprise", cible_apres: m.cible_apres, reprise: rp, reprises: m.reprises,
                  charge_kg: e.charge_kg, materiel_id: e.materiel_id || null }, base));
              }
            } else if (m.type === "tenue_position") {
              etapes.push(Object.assign({ type: "methode", methode: "tenue", duree_s: m.secondes, position: m.position, reprise: 1 }, base));
            }
          }
          /* « Il t'en restait combien ? » : après le dernier tour, sans « le plus possible ». */
          if (t === b.tours && e.le_plus_possible === "aucun" && e.mesure === "fois" && L.categorie === "exercice") {
            etapes.push({ type: "reste", bloc: bi + 1, tour: t, tours: b.tours, id: e.id, nom: L.nom || e.id });
          }
          if (e.change && etapes[0].modifies.indexOf(e.id) === -1) etapes[0].modifies.push(e.id);
          var dernierExercice = ei === b.exercices.length - 1, dernierTour = t === b.tours;
          if (!dernierExercice) {
            if (b.repos_entre_exercices_s > 0) etapes.push({ type: "repos", duree_s: b.repos_entre_exercices_s, raison: "entre_exercices", bloc: bi + 1 });
          } else if (!dernierTour) {
            if (b.repos_fin_tour_s > 0) etapes.push({ type: "repos", duree_s: b.repos_fin_tour_s, raison: "fin_tour", bloc: bi + 1 });
          } else if (bi < blocs.length - 1 && b.repos_avant_bloc_suivant_s > 0) {
            var suivant = blocs[bi + 1];
            etapes.push({ type: "repos", duree_s: b.repos_avant_bloc_suivant_s, raison: "avant_bloc", bloc: bi + 1,
              reglage_suivant: suivant.reglage ? suivant.reglage.slice() : [] });
          }
        }
      }
    }
    etapes.push({ type: "fin", seance_id: seance.id, but_records: seance.but_records });
    return { ok: true, seance: seance, etapes: etapes };
  }

  /* Durée minimale des repos, en secondes (aide à comparer avec la durée estimée). */
  function dureeRepos(deroule) {
    return deroule.etapes.reduce(function (t, e) { return t + (e.type === "repos" ? e.duree_s : 0); }, 0);
  }


  /* ==========================================================
     SÉANCE EN COURS : navigation, saisie, retour, passer
     État gardé hors contrat (magasin meta, clé « seance_en_cours »).
     ========================================================== */
  var RAISONS_PASSER = ["Matériel", "Gêne", "Temps", "Autre"];

  function cleTour(e) { return e.bloc + "|" + e.id + "|" + e.tour; }
  function cleExercice(e) { return e.bloc + "|" + e.id; }

  function nouvelleSeance(deroule, maintenant) {
    return { programme_id: deroule.etapes[0].programme_id, seance_id: deroule.etapes[0].seance_id,
             commencee_le: maintenant || new Date().toISOString(), index: 0,
             resultats: {}, passes: {}, repos_fin: null };
  }

  /* Écrans visibles : sans les exercices passés, ni les repos devenus inutiles.
     Un repos n'est gardé que s'il suit un exercice ; de deux repos qui se suivent,
     on garde le second (fin de tour ou avant bloc, qui porte le réglage suivant) ;
     pas de repos juste avant la fin. */
  function ecransVisibles(deroule, etat) {
    var E = deroule.etapes, garde = [];
    for (var i = 0; i < E.length; i++) {
      var e = E[i];
      if ((e.type === "exercice" || e.type === "methode" || e.type === "reste") && (etat.passes[cleExercice(e)] || (etat.douleurs || {})[cleExercice(e)])) continue;
      if (e.type === "repos") {
        var prec = garde.length ? E[garde[garde.length - 1]] : null;
        if (!prec || (prec.type !== "exercice" && prec.type !== "methode" && prec.type !== "reste" && prec.type !== "repos")) continue;
        if (prec.type === "repos") garde.pop();
      }
      if (e.type === "fin" && garde.length && E[garde[garde.length - 1]].type === "repos") garde.pop();
      garde.push(i);
    }
    return garde;
  }

  /* Écran courant (objet), et sa position parmi les écrans visibles. */
  function ecranCourant(deroule, etat) {
    var vis = ecransVisibles(deroule, etat);
    if (vis.indexOf(etat.index) === -1) {
      var suivant = vis.filter(function (i) { return i > etat.index; })[0];
      etat.index = suivant !== undefined ? suivant : vis[vis.length - 1];
    }
    return { etape: deroule.etapes[etat.index], rang: vis.indexOf(etat.index) + 1, total: vis.length };
  }

  /* Valeur à afficher dans la saisie : le tour déjà saisi, sinon la cible. */
  function valeurAffichee(etape, etat) {
    if (etape.type === "methode") {
      var vm = (etat.methodes || {})[cleMethode(etape)];
      return vm !== undefined ? vm : (typeof etape.cible_apres === "number" ? etape.cible_apres : Math.round(etape.cible_tour / 2));
    }
    var r = etat.resultats[cleTour(etape)];
    return r !== undefined ? r : etape.cible;
  }

  function avancer(deroule, etat) {
    var vis = ecransVisibles(deroule, etat);
    var suivant = vis.filter(function (i) { return i > etat.index; })[0];
    if (suivant !== undefined) etat.index = suivant;
    return etat;
  }

  /* Valide le tour : la valeur remplace toute saisie précédente (aucun doublon). */
  function cleMethode(e) { return cleTour(e) + "|" + e.reprise; }

  /* Bornes de saisie : nombre entier, de 0 à 500 fois, ou de 0 à 3600 s. */
  var BORNES = { fois: 500, duree: 3600 };
  var MESSAGES_SAISIE = { entier: "Entre un nombre entier.", hors_bornes: "Nombre entre 0 et " };

  function borneMax(etape) { return etape.type === "exercice" && etape.mesure === "duree" ? BORNES.duree : BORNES.fois; }

  /* Contrôle une saisie (texte du pavé numérique, ou nombre). Hors bornes : refusée. */
  function controlerSaisie(valeur, etape) {
    var t = typeof valeur === "number" ? String(valeur) : String(valeur === undefined || valeur === null ? "" : valeur).trim();
    if (!/^-?\d+$/.test(t)) return { ok: false, message: MESSAGES_SAISIE.entier };
    var n = Number(t), max = borneMax(etape);
    if (n < 0 || n > max) return { ok: false, message: MESSAGES_SAISIE.hors_bornes + max + "." };
    return { ok: true, valeur: n };
  }

  function validerTour(deroule, etat, valeur) {
    var e = deroule.etapes[etat.index];
    var saisie = (e.type === "methode" && (e.methode === "charge_baissee" || e.methode === "reprise")) || e.type === "exercice";
    if (!saisie) return avancer(deroule, etat);
    var c = controlerSaisie(valeur, e);
    if (!c.ok) { etat.erreur_saisie = c.message; return etat; } // refusée : rien n'est noté, on reste
    delete etat.erreur_saisie;
    if (e.type === "methode") {
      etat.methodes = etat.methodes || {};
      etat.methodes[cleMethode(e)] = c.valeur;
    } else etat.resultats[cleTour(e)] = c.valeur;
    return avancer(deroule, etat);
  }

  /* Retour : écran visible précédent, sans les repos (un repos passé ne se refait pas). */
  function retour(deroule, etat) {
    if (etat.arretee && deroule.etapes[etat.index].type === "fin") { // annule l'arrêt
      etat.index = etat.arretee.index; delete etat.arretee; return etat;
    }
    var vis = ecransVisibles(deroule, etat);
    var avant = vis.filter(function (i) { return i < etat.index && deroule.etapes[i].type !== "repos"; });
    if (avant.length) etat.index = avant[avant.length - 1];
    return etat;
  }

  /* Passer : tout l'exercice (ce bloc) est noté passé, avec sa raison. */
  function passer(deroule, etat, raison) {
    var e = deroule.etapes[etat.index];
    if (e.type !== "exercice" || RAISONS_PASSER.indexOf(raison) === -1) return { ok: false, etat: etat };
    etat.passes[cleExercice(e)] = { id: e.id, bloc: e.bloc, raison: raison, tour: e.tour };
    avancer(deroule, etat);
    return { ok: true, etat: etat };
  }

  /* Exercices faits, au format du contrat (exercice_fait, sans les champs calculés).
     Les exercices passés n'y figurent pas : aucun effet sur les records ni sur « raté ». */
  function exercicesFaits(deroule, etat) {
    var faits = {}, ordre = [];
    deroule.etapes.forEach(function (e) {
      if (e.type !== "exercice" || e.type_bloc === "echauffement" || e.type_bloc === "etirements") return;
      var k = cleExercice(e);
      if (!faits[k]) {
        faits[k] = { id: e.id, charge_kg: e.charge_kg, prevu: [], realise: [], le_plus_possible: "aucun", retire: false };
        if (e.materiel_id) faits[k].materiel_id = e.materiel_id;
        ordre.push(k);
      }
      if (e.methode && !faits[k].methode) faits[k].methode = e.methode.type;
      if (e.methode && (e.methode.type === "charge_baissee" || e.methode.type === "pause_courte")) {
        var reprises = e.methode.type === "pause_courte" ? e.methode.reprises : 1;
        for (var rp = 1; rp <= reprises; rp++) {
          var vm = (etat.methodes || {})[cleTour(e) + "|" + rp];
          if (vm !== undefined) faits[k].fois_apres_methode = (faits[k].fois_apres_methode || 0) + vm;
        }
      }
      faits[k].prevu[e.tour - 1] = e.cible;
      var r = etat.resultats[cleTour(e)];
      if (r !== undefined) faits[k].realise[e.tour - 1] = r;
      if (e.le_plus_possible) faits[k].le_plus_possible = e.tour === e.tours && faits[k].le_plus_possible === "aucun" ? "dernier_tour" : "tous_les_tours";
    });
    return ordre.map(function (k) {
      var f = faits[k];
      f.realise = f.realise.filter(function (x) { return x !== undefined; });
      return f;
    }).map(function (f, i) {
      var d = (etat.douleurs || {})[ordre[i]];
      if (d) { f.retire = true; f.douleur_zone = d.zone; }
      var r = (etat.restes || {})[ordre[i]];
      if (r !== undefined && f.le_plus_possible === "aucun") f.il_en_restait = r;
      return f;
    }).filter(function (f, i) {
      /* passé sans aucun tour fait : absent ; passé après des tours : gardé, incomplet ; douleur : toujours gardé */
      return f.retire || f.realise.length > 0 || !etat.passes[ordre[i]];
    });
  }

  /* Mentions « Passé : <nom> (<raison>, après n tours). », dans l'ordre de la séance. */
  function mentionsPasses(deroule, etat) {
    var vues = {}, liste = [];
    deroule.etapes.forEach(function (e) {
      if (e.type !== "exercice") return;
      var k = cleExercice(e), p = etat.passes[k];
      if (!p || vues[k]) return;
      vues[k] = true;
      var faits = 0;
      for (var t = 1; t <= e.tours; t++) if (etat.resultats[e.bloc + "|" + e.id + "|" + t] !== undefined) faits++;
      var apres = faits === 0 ? "" : ", après " + faits + (faits === 1 ? " tour" : " tours");
      liste.push("Passé : " + e.nom + " (" + p.raison + apres + ").");
    });
    return liste;
  }

  /* Commentaire du bilan : mentions « Passé » en tête, jamais coupées, puis le mot libre.
     Plus de 300 caractères : l'appli prévient avant l'export. */
  var MAX_COMMENTAIRE = 300;
  function composerCommentaire(mentions, motLibre) {
    var tete = mentions.join(" ");
    var mot = String(motLibre || "").trim();
    var texte = tete && mot ? tete + " " + mot : (tete || mot);
    var longueurTexte = Array.from(texte).length;
    if (Array.from(tete).length > MAX_COMMENTAIRE) {
      return { ok: false, code: "mentions_trop_longues", texte: texte,
               cause: "Trop d'exercices passés pour le commentaire.", correction: "Préviens Coach à part, dans la conversation." };
    }
    if (longueurTexte > MAX_COMMENTAIRE) {
      var place = MAX_COMMENTAIRE - Array.from(tete).length - (tete ? 1 : 0);
      return { ok: false, code: "commentaire_trop_long", texte: texte, en_trop: longueurTexte - MAX_COMMENTAIRE, place_mot: place,
               cause: "Commentaire trop long : " + (longueurTexte - MAX_COMMENTAIRE) + " caractères en trop.",
               correction: "Raccourcis ton mot libre à " + place + " caractères." };
    }
    return { ok: true, texte: texte };
  }


  /* ---------- Douleur, « Il t'en restait », fin ---------- */
  var ZONES_DOULEUR = [["Épaule", "epaule"], ["Coude", "coude"], ["Poignet", "poignet"], ["Dos", "dos"], ["Genou", "genou"], ["Autre", "autre"]];
  var CHOIX_RESTE = [["0", 0], ["1", 1], ["2", 2], ["3 ou plus", 3]];

  /* « Douleur » : l'exercice est retiré pour la séance, avec la zone. */
  function douleur(deroule, etat, zone) {
    var e = deroule.etapes[etat.index];
    var zones = ZONES_DOULEUR.map(function (z) { return z[1]; });
    if ((e.type !== "exercice" && e.type !== "methode") || zones.indexOf(zone) === -1) return { ok: false, etat: etat };
    etat.douleurs = etat.douleurs || {};
    etat.douleurs[cleExercice(e)] = { id: e.id, bloc: e.bloc, zone: zone, tour: e.tour };
    avancer(deroule, etat);
    return { ok: true, etat: etat };
  }

  function noterReste(deroule, etat, n) {
    var e = deroule.etapes[etat.index];
    if (e.type !== "reste" || [0, 1, 2, 3].indexOf(n) === -1) return { ok: false, etat: etat };
    etat.restes = etat.restes || {};
    etat.restes[cleExercice(e)] = n;
    avancer(deroule, etat);
    return { ok: true, etat: etat };
  }


  /* « Arrêter la séance » : ce qui est fait est gardé, le reste est « non fait ».
     Les exercices incomplets ne comptent ni pour le total, ni pour les propositions,
     ni pour « raté deux semaines ». */
  var TEXTE_DOULEUR = "Brûlure du muscle : normal. Pincement dans l'articulation : arrête.";
  var QUESTION_ARRET = "Arrêter la séance ? Ce qui est fait est gardé.";

  function dernierBlocFait(deroule, etat) {
    var n = 0;
    deroule.etapes.forEach(function (e) {
      if (e.type === "exercice" && etat.resultats[cleTour(e)] !== undefined && e.bloc > n) n = e.bloc;
    });
    return n;
  }

  function arreterSeance(deroule, etat) {
    etat.arretee = { bloc: dernierBlocFait(deroule, etat), index: etat.index };
    etat.index = deroule.etapes.length - 1; // écran de fin
    return etat;
  }

  /* Mentions du commentaire pour une séance : l'arrêt d'abord, puis les « Passé ». */
  function mentionsSeance(deroule, etat) {
    var l = [];
    if (etat.arretee) l.push(etat.arretee.bloc > 0 ? "Séance arrêtée après le bloc " + etat.arretee.bloc + "." : "Séance arrêtée avant le premier bloc.");
    return l.concat(mentionsPasses(deroule, etat));
  }

  /* Séance faite, au format du contrat (bilan, $defs seance), puis évaluée. */
  function terminerSeance(deroule, etat, contexte) {
    var debut = deroule.etapes[0];
    var faits = exercicesFaits(deroule, etat);
    var fin = contexte.maintenant;
    var seance = {
      seance_id: debut.seance_id,
      date: jourLocal(fin),
      profil: debut.profil,
      duree_prevue_min: debut.duree_estimee_min,
      duree_reelle_min: Math.max(0, Math.round((fin.getTime() - new Date(etat.commencee_le).getTime()) / 60000)),
      terminee: !etat.arretee && contexte.terminee !== false,
      but_records: debut.but_records,
      records_battus: 0, nouveaux_records: 0,
      difficulte: contexte.difficulte, j_ai_aime: contexte.j_ai_aime,
      coupures_ecran: contexte.coupures_ecran || 0,
      exercices: faits
    };
    return evaluerSeance(seance, contexte.records, contexte.programme, contexte.bibliotheque, contexte.historique);
  }

  /* Phrases de l'écran de fin. */
  function texteBilanSeance(seance) {
    var l = ["Records battus : " + seance.records_battus + ". But : " + seance.but_records + "."];
    l.push(seance.records_battus >= seance.but_records ? "But atteint." : "But manqué de " + (seance.but_records - seance.records_battus) + ".");
    if (seance.nouveaux_records) l.push("Nouveaux records : " + seance.nouveaux_records + ".");
    l.push("Durée : " + seance.duree_reelle_min + " min.");
    return l;
  }

  /* Texte de la charge, selon le matériel du profil. */
  function texteCharge(etape, profil) {
    if (!etape.charge_kg) return "Poids du corps";
    var kg = String(etape.charge_kg).replace(".", ",") + " kg";
    var m = null, genre = null;
    (profil ? profil.paires : []).forEach(function (x) { if (x.id === etape.materiel_id) { m = x; genre = "paire"; } });
    (profil ? profil.poids_seuls : []).forEach(function (x) { if (x.id === etape.materiel_id) { m = x; genre = "seul"; } });
    if (genre === "seul") return kg + (m.objet === "kettlebell" ? " (kettlebell)" : " (un haltère)");
    return kg + " chaque haltère";
  }

  var TEXTES_METHODE = {
    charge_baissee: "Baisse la charge, continue sans pause.",
    pause: "Courte pause, puis reprends.",
    reprise: "Reprends à la même charge.",
    tenue: "Tiens la position."
  };

  function texteDescente(m) { return "Descente lente : " + m.secondes_descente + " s."; }

  function texteCible(etape) {
    var t = etape.mesure === "duree" ? etape.cible + " s" : etape.cible + " fois";
    return t + (etape.cotes === 2 ? " chaque côté" : "");
  }


  /* ==========================================================
     CHRONOS ET BIP (LOT 4, étape 4)
     Tout se calcule sur l'heure réelle (Date.now) : un chrono reprend à la bonne
     seconde après une mise en arrière-plan ou une fermeture de l'appli.
     ========================================================== */
  var PREPARATION_S = 5;          // décompte « Mets-toi en position. »
  var TEXTE_PREPARATION = "Mets-toi en position.";
  var AVANCE_REPOS_S = 10;        // bip court 10 s avant la fin du repos
  var REPOS_SANS_AVANCE_S = 15;   // pas de bip d'avance pour 15 s ou moins

  function secondesRestantes(finMs, maintenantMs) {
    return Math.max(0, Math.ceil((finMs - maintenantMs) / 1000));
  }

  /* Phases d'un exercice en durée : mise en position (5 s), effort ;
     avec deux côtés : mise en position, côté 1, mise en position, côté 2.
     Fin d'une mise en position : bip court (départ). Fin d'un effort : bip de fin. */
  function phasesDuree(etape) {
    var prep = { nom: TEXTE_PREPARATION, s: PREPARATION_S, preparation: true };
    if (etape.cotes === 2) return [prep, { nom: "Côté 1", s: etape.cible }, copie(prep), { nom: "Côté 2", s: etape.cible }];
    return [prep, { nom: "", s: etape.cible }];
  }


  /* Durée faite quand on arrête le chrono : secondes d'effort tenues, par côté.
     Deux côtés (décision de Nicolas, 18:15) : côté 2 pas commencé → le temps du côté 1 ;
     côté 2 commencé → le plus petit des deux. */
  function dureeFaite(etape, debutMs, arretMs) {
    var phases = phasesDuree(etape), ecoule = Math.max(0, (arretMs - debutMs) / 1000), cumul = 0, efforts = [];
    phases.forEach(function (ph) {
      if (!ph.preparation && ecoule > cumul) efforts.push(Math.floor(Math.min(ph.s, ecoule - cumul)));
      cumul += ph.s;
    });
    return efforts.length ? Math.min.apply(null, efforts) : 0;
  }
  function dureeTotaleMs(etape) {
    return phasesDuree(etape).reduce(function (t, ph) { return t + ph.s; }, 0) * 1000;
  }

  /* Où en est le chrono : phase en cours, secondes restantes, phases terminées. */
  function etatChrono(phases, debutMs, maintenantMs) {
    var ecoule = Math.max(0, (maintenantMs - debutMs) / 1000), cumul = 0;
    for (var i = 0; i < phases.length; i++) {
      if (ecoule < cumul + phases[i].s) return { phase: i, nom: phases[i].nom, reste: Math.ceil(cumul + phases[i].s - ecoule), finies: i, fini: false };
      cumul += phases[i].s;
    }
    return { phase: phases.length - 1, nom: phases[phases.length - 1].nom, reste: 0, finies: phases.length, fini: true };
  }

  /* Deux sons : court (départ, avance) et fin. */
  var SONS = { court: { hz: 1320, s: 0.12 }, fin: { hz: 880, s: 0.4 } };

  /* Son WAV fabriqué dans l'appli : voie de secours du bip. */
  function wavBip(type) {
    var son = SONS[type || "fin"] || SONS.fin;
    var taux = 8000, n = Math.round(taux * son.s), octets = [];
    function u32(v) { octets.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >> 24) & 255); }
    function u16(v) { octets.push(v & 255, (v >> 8) & 255); }
    function txt(t) { for (var i = 0; i < t.length; i++) octets.push(t.charCodeAt(i)); }
    txt("RIFF"); u32(36 + n * 2); txt("WAVE"); txt("fmt "); u32(16); u16(1); u16(1); u32(taux); u32(taux * 2); u16(2); u16(16);
    txt("data"); u32(n * 2);
    for (var k = 0; k < n; k++) { var v = Math.round(Math.sin(2 * Math.PI * son.hz * k / taux) * 12000); u16(v < 0 ? v + 65536 : v); }
    var bin = ""; for (var j = 0; j < octets.length; j++) bin += String.fromCharCode(octets[j]);
    return "data:audio/wav;base64," + (typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64"));
  }

  /* Bip : Web Audio d'abord (son joué même en mode silencieux grâce à audioSession),
     puis l'élément audio en secours. Renvoie la voie utilisée, ou null. */
  function creerBip(win) {
    var ctx = null, secours = {};
    function preparer() {
      try { if (win.navigator && win.navigator.audioSession) win.navigator.audioSession.type = "playback"; } catch (e) { /* sans effet */ }
      try {
        var C = win.AudioContext || win.webkitAudioContext;
        if (C && !ctx) ctx = new C();
        if (ctx && ctx.state === "suspended" && ctx.resume) ctx.resume();
      } catch (e) { ctx = null; }
      try { if (win.Audio) for (var t in SONS) if (!secours[t]) secours[t] = new win.Audio(wavBip(t)); } catch (e) { secours = {}; }
    }
    function jouer(type) {
      var son = SONS[type || "fin"] || SONS.fin;
      try {
        if (ctx) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.frequency.value = son.hz; g.gain.value = 0.3;
          o.connect(g); g.connect(ctx.destination);
          o.start(); o.stop(ctx.currentTime + son.s);
          return "web_audio";
        }
      } catch (e) { /* passe au secours */ }
      try {
        var a = secours[type || "fin"];
        if (a) { a.currentTime = 0; var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); return "audio"; }
      } catch (e) { /* rien */ }
      return null;
    }
    return { preparer: preparer, jouer: jouer };
  }


  /* ==========================================================
     MAINTIEN DE L'ÉCRAN ALLUMÉ (LOT 4, étape 7)
     1. Wake Lock, demandé au lancement, redemandé au retour au premier plan, relâché à la fin.
     2. Secours : vidéo muette en boucle (LOT 0).
     3. Sinon : avertissement avec le réglage iOS à changer.
     Une coupure = le maintien saute alors que l'appli est à l'écran.
     ========================================================== */
  var VIDEO_SECOURS = "data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAANybW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAB9AAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAApx0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAB9AAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAfQAAAAAAABAAAAAAIUbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAUABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABv21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAX9zdGJsAAAAt3N0c2QAAAAAAAAAAQAAAKdhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAEAAQABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAALWF2Y0MBQsAe/+EAFmdCwB7aEJsBEAAAAwAQAAADAUDxYuoBAARozjyAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAADWwAAA1sAAAAGHN0dHMAAAAAAAAAAQAAABQAAAQAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAAcc3RzYwAAAAAAAAABAAAAAQAAABQAAAABAAAAZHN0c3oAAAAAAAAAAAAAABQAAAKdAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAABRzdGNvAAAAAAAAAAEAAAOiAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAA2NtZGF0AAACewYF//933EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTEgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MToweDEgbWU9aGV4IHN1Ym1lPTIgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MCBtZV9yYW5nZT0xNiBjaHJvbWFfbWU9MSB0cmVsbGlzPTAgOHg4ZGN0PTAgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9MCB0aHJlYWRzPTIgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIHN0aXRjaGFibGU9MSBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9MCB3ZWlnaHRwPTAga2V5aW50PTI1MCBrZXlpbnRfbWluPTEwIHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9MTAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAGmWIhAS///8PRQABIF8nJyddddddddddddeAAAAABkGaIBLwjAAAAAZBmkAS8IwAAAAGQZpgEvCMAAAABkGagBLwjAAAAAZBmqAS8IwAAAAGQZrAEvCMAAAABkGa4BLwjAAAAAZBmwAS8IwAAAAGQZsgEvCMAAAABkGbQBLwjAAAAAZBm2AS8IwAAAAGQZuAEvCMAAAABkGboBLwjAAAAAZBm8AS8IwAAAAGQZvgEvCMAAAABkGaABLwjAAAAAZBmiAS8IwAAAAGQZpAEfCMAAAABkGaYBDwjA==";
  var TEXTES_MAINTIEN = {
    maintenu: "Écran maintenu allumé",
    secours: "Écran allumé (secours)",
    aucun: "Écran non maintenu"
  };
  var AVERTISSEMENT_ECRAN = [
    "L'écran risque de s'éteindre pendant la séance.",
    "Ouvre Réglages, puis Luminosité et affichage.",
    "Touche Verrouillage automatique, puis Jamais.",
    "Remets ton réglage habituel après la séance."
  ];

  /* journal(evenement) : note un événement du contrat (maintien_accorde, maintien_refuse,
     maintien_relache, secours_active, coupure_detectee). */
  function creerMaintien(win, journal, quandChange) {
    var doc = win.document, nav = win.navigator || {};
    var verrou = null, video = null, actif = false, etat = "aucun", coupures = 0, relachePrevu = false;
    function changer(e) { etat = e; if (quandChange) quandChange(e); }

    function secours() {
      try {
        if (!video) {
          video = doc.createElement("video");
          video.className = "video-secours";
          video.muted = true; video.playsInline = true; video.loop = true; video.preload = "auto";
          video.src = VIDEO_SECOURS;
          video.addEventListener("pause", function () {
            if (actif && etat === "secours" && !doc.hidden) { coupures++; journal("coupure_detectee"); relancerVideo(); }
          });
          doc.body.appendChild(video);
        }
        return relancerVideo();
      } catch (e) { refuser(); return Promise.resolve(etat); }
    }
    function relancerVideo() {
      var p;
      try { p = video.play(); } catch (e) { p = Promise.reject(e); }
      return Promise.resolve(p).then(function () {
        if (etat !== "secours") { journal("secours_active"); changer("secours"); }
        return etat;
      }, function () { refuser(); return etat; });
    }
    function refuser() { if (etat !== "aucun" || actif) { journal("maintien_refuse"); } changer("aucun"); }

    function demander() {
      if (!actif) return Promise.resolve(etat);
      if (!nav.wakeLock || typeof nav.wakeLock.request !== "function") return secours();
      return Promise.resolve().then(function () { return nav.wakeLock.request("screen"); }).then(function (v) {
        verrou = v;
        journal("maintien_accorde");
        changer("maintenu");
        try { if (video) video.pause(); } catch (e) { /* rien */ } // la vidéo n'est plus utile
        if (v && v.addEventListener) v.addEventListener("release", function () {
          if (v.remplace) return; // ancien verrou relâché par l'appli au retour : rien à noter
          verrou = null;
          if (relachePrevu) return;
          if (actif && !doc.hidden) { coupures++; journal("coupure_detectee"); demander(); }
          else journal("maintien_relache");
        });
        return etat;
      }, function () { return secours(); });
    }

    /* depart : coupures déjà comptées (reprise d'une séance après fermeture de l'appli). */
    function demarrer(depart) { actif = true; relachePrevu = false; coupures = depart || 0; return demander(); }

    function arreter() {
      actif = false; relachePrevu = true;
      var fin = verrou && verrou.release ? Promise.resolve(verrou.release()).catch(function () {}) : Promise.resolve();
      verrou = null;
      try { if (video) video.pause(); } catch (e) { /* rien */ }
      journal("maintien_relache");
      return fin.then(function () { return etat; });
    }

    /* À chaque retour au premier plan, le maintien est redemandé, même s'il semble tenir :
       iOS peut l'avoir perdu sans prévenir. L'ancien verrou est relâché sans être compté. */
    function auRetour() {
      if (!actif || doc.hidden) return Promise.resolve(etat);
      var ancien = verrou;
      verrou = null;
      if (ancien) {
        ancien.remplace = true;
        try { Promise.resolve(ancien.release && ancien.release()).catch(function () {}); } catch (e) { /* rien */ }
      }
      return demander();
    }

    return { demarrer: demarrer, arreter: arreter, auRetour: auRetour,
             etat: function () { return etat; }, coupures: function () { return coupures; } };
  }

  /* « Écran resté allumé : oui. » / « … : non (2 coupures). » */
  function texteEcranReste(coupures, refuse) {
    if (refuse) return "Écran resté allumé : non (maintien refusé).";
    if (!coupures) return "Écran resté allumé : oui.";
    return "Écran resté allumé : non (" + coupures + (coupures === 1 ? " coupure)." : " coupures).");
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
  var ECARTS_MONTRES = 1; // pas de défilement : le premier écart, puis « Et n autres écarts. »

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
    zone.hidden = true; // montré seulement si la copie échoue (pas de défilement)
    var bouton = el(doc, "button", "bouton bouton-principal", "Copier pour Coach");
    bouton.type = "button";
    var info = el(doc, "p", "info-copie");
    bouton.addEventListener("click", function () {
      return copierTexte(texte, presse).then(function (c) {
        info.textContent = c.message;
        if (!c.ok) { zone.hidden = false; zone.focus(); zone.select(); }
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
      var rs = $("resultat-sauvegarde"); if (rs) vider(rs); // un seul message à la fois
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
        if (ecarts) {
          r.ecarts.slice(0, ECARTS_MONTRES).forEach(function (e) {
            ecarts.appendChild(el(doc, "li", "ecart", e.id + " — " + e.description + " Attendu : " + e.attendu + ". Obtenu : " + e.obtenu + "."));
          });
          var plus = r.ecarts.length - ECARTS_MONTRES;
          if (plus > 0) ecarts.appendChild(el(doc, "li", "ecart", "Et " + plus + (plus === 1 ? " autre écart." : " autres écarts.")));
        }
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
      operations++; // pas de mise à jour pendant un import
      var fin = function (r) { if (bt) bt.disabled = false; operations--; appliquerMiseAJour(); return r; };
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
            afficherAccueil();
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

    /* ---------- Séance guidée ---------- */
    var enCours = null; // { deroule, etat, profil }
    var bip = deps.bip || creerBip(win);
    var maintenantMs = function () { return (deps.horloge ? deps.horloge() : new Date()).getTime(); };
    var zoneChrono = null; // élément mis à jour par tic()
    var journalAttente = []; // événements du maintien, enregistrés dans journal_ecran
    function noterEcran(evenement) {
      var entree = { date_heure: (deps.horloge ? deps.horloge() : new Date()).toISOString(), evenement: evenement };
      if (enCours) entree.seance_id = enCours.etat.seance_id;
      journalAttente.push(entree);
      return stockage.modifier(function (e) {
        e.journal_ecran = e.journal_ecran.concat(journalAttente.splice(0));
        if (e.journal_ecran.length > 500) e.journal_ecran = e.journal_ecran.slice(-500);
      });
    }
    var maintien = deps.maintien || creerMaintien(win, noterEcran, function () { majIndicateur(); });
    var refusVu = false;
    function majIndicateur() {
      var i = $("indicateur-ecran");
      if (!i) return;
      var e = maintien.etat();
      if (e === "aucun") refusVu = true;
      i.textContent = TEXTES_MAINTIEN[e];
      if (e === "maintenu") i.className = "indicateur-ecran indicateur-ok";
      else if (e === "secours") i.className = "indicateur-ecran indicateur-secours";
      else i.className = "indicateur-ecran indicateur-ko";
    }

    /* Accueil sans défilement : Séances et menu ; chaque carte s'ouvre en page, avec « Retour à l'accueil ». */
    var PAGES = ["aujourdhui", "mesures", "bilan", "materiel", "import", "reglages"];
    function montrerPage(nom) {
      PAGES.forEach(function (n) { var pg = $("page-" + n); if (pg) pg.hidden = n !== nom; });
      ["carte-seances", "menu-accueil", "alertes"].forEach(function (id) { var x = $(id); if (x) x.hidden = !!nom; });
      if (nom !== "reglages" && $("zone-effacer") && !$("zone-effacer").hidden) zoneEffacer(false);
      if (nom !== "reglages" && $("zone-restaurer") && !$("zone-restaurer").hidden) zoneRestaurer(false);
      if (win.scrollTo) try { win.scrollTo(0, 0); } catch (e) { /* jsdom */ }
    }
    PAGES.forEach(function (n) {
      var b = $("ouvrir-" + n);
      if (b) b.addEventListener("click", function () { if (n === "aujourdhui") afficherAujourdhui(); if (n === "mesures") afficherMesures(); if (n === "bilan") { bilanCourant = null; afficherBilan(); } montrerPage(n); });
    });
    Array.prototype.forEach.call(doc.querySelectorAll(".retour-page"), function (b) {
      b.addEventListener("click", function () { montrerPage(null); });
    });

    var aReprendre = null; // séance en cours lue au lancement (meta « seance_en_cours »)

    function afficherAccueil() {
      var acc = $("accueil"), ecr = $("ecran-seance");
      if (acc) acc.hidden = false;
      if (ecr) { ecr.hidden = true; vider(ecr); }
      afficherMateriel();
      majRappel();
      win.setTimeout ? win.setTimeout(appliquerMiseAJour, 0) : appliquerMiseAJour(); // libre à l'accueil
      var etat = stockage.lire(), zone = $("liste-seances"), titre = $("programme-actif");
      if (!zone || !etat) return;
      vider(zone);
      var prog = etat.programmes.filter(function (p) { return p.id === etat.reglages.programme_actif; })[0];
      if (!prog) { if (titre) titre.textContent = "Aucun programme importé."; return; }
      if (titre) titre.textContent = prog.nom + " — " + prog.phase.nom + ", semaine " + prog.phase.semaine_numero + " sur " + prog.phase.semaines_total + ".";
      var suspendue = enCours && !enCours.resume ? enCours.etat : aReprendre;
      if (suspendue) {
        var sp = etat.programmes.filter(function (p) { return p.id === suspendue.programme_id; })[0];
        var se = sp && sp.seances.filter(function (x) { return x.id === suspendue.seance_id; })[0];
        if (se) {
          zone.appendChild(el(doc, "p", "texte", "Séance en cours : " + se.nom + "."));
          zone.appendChild(bouton("Reprendre la séance", "bouton-principal", function () { reprendre(); }));
          return; // une seule séance à la fois
        }
        aReprendre = null; enCours = null; // programme remplacé : séance introuvable
        stockage.ecrireCle("seance_en_cours", null);
      }
      prog.seances.forEach(function (s) {
        var b = el(doc, "button", "bouton bouton-principal", "Commencer : " + s.nom);
        b.type = "button";
        b.addEventListener("click", function () { commencer(s.id); });
        zone.appendChild(b);
      });
    }

    function enregistrerSeance() {
      if (enCours) enCours.etat.coupures = maintien.coupures();
      return stockage.ecrireCle("seance_en_cours", enCours ? enCours.etat : null);
    }

    /* Reprise : même écran ; repos et chrono reprennent à la bonne seconde (heure réelle). */
    function reprendre() {
      return pret.then(function () { return chargerContrat(); }).then(function (c) {
        bip.preparer(); // geste de l'utilisateur
        if (!enCours || enCours.resume) {
          var st = aReprendre, etat = stockage.lire();
          var prog = etat.programmes.filter(function (p) { return p.id === st.programme_id; })[0];
          var d = construireDeroule(prog, st.seance_id, c.bibliotheque);
          var profil = etat.materiel.profils.filter(function (p) { return p.id === d.seance.profil; })[0];
          enCours = { deroule: d, etat: st, profil: profil };
          aReprendre = null;
        }
        refusVu = false;
        return maintien.demarrer(enCours.etat.coupures || 0).then(function () { afficherEcran(); return enCours; });
      });
    }


    /* ---------- Aujourd'hui ---------- */
    function majRappel() {
      var r = $("rappel-suivi"), etat = stockage.lire();
      if (!r || !etat) return;
      r.textContent = TEXTE_RAPPEL;
      r.hidden = !rappelSuivi(etat, deps.horloge ? deps.horloge() : new Date());
    }
    var jourChoisi = null, sommeilChoisi = null;
    function afficherAujourdhui(date) {
      var zone = $("zone-aujourdhui"), etat = stockage.lire();
      if (!zone || !etat) return;
      var maintenant = deps.horloge ? deps.horloge() : new Date();
      var jours = joursCorrigeables(maintenant);
      jourChoisi = date || jours[0].date;
      var ligne = ligneDuJour(etat, jourChoisi) || {};
      sommeilChoisi = ligne.sommeil || null;
      vider(zone);
      var choixJour = el(doc, "div", "choix choix-jour");
      jours.forEach(function (j) {
        choixJour.appendChild(bouton(j.libelle, j.date === jourChoisi ? "bouton-choix choisi" : "bouton-choix", function () { afficherAujourdhui(j.date); }));
      });
      zone.appendChild(choixJour);
      zone.appendChild(el(doc, "p", "texte", "Poids du matin, à jeun (kg)"));
      var champ = el(doc, "input", "champ-suivi", "");
      champ.id = "saisie-poids";
      champ.type = "text"; champ.inputMode = "decimal"; champ.autocomplete = "off";
      champ.value = ligne.pesee_kg !== undefined ? String(ligne.pesee_kg).replace(".", ",") : "";
      zone.appendChild(champ);
      zone.appendChild(el(doc, "p", "texte", "Sommeil de la nuit (1 à 5)"));
      var choixS = el(doc, "div", "choix");
      [1, 2, 3, 4, 5].forEach(function (n) {
        var b = bouton(String(n), sommeilChoisi === n ? "bouton-choix choisi" : "bouton-choix", function () {
          sommeilChoisi = sommeilChoisi === n ? null : n; // second appui : efface
          Array.prototype.forEach.call(choixS.querySelectorAll("button"), function (x) {
            x.className = "bouton " + (Number(x.textContent) === sommeilChoisi ? "bouton-choix choisi" : "bouton-choix");
          });
        });
        choixS.appendChild(b);
      });
      zone.appendChild(choixS);
      var msg = el(doc, "p", "resultat", "");
      msg.id = "resultat-aujourdhui";
      zone.appendChild(bouton("Enregistrer", "bouton-principal", function () {
        var lp = lirePoids(champ.value);
        if (!lp.ok) { msg.textContent = lp.message; msg.className = "resultat resultat-ko"; return Promise.resolve(lp); }
        var r = null;
        return stockage.modifier(function (e) {
          r = noterJour(e, jourChoisi, { pesee_kg: lp.valeur, sommeil: sommeilChoisi }, maintenant);
          if (!r.ok) throw new Error(r.message);
        }).then(function (m) {
          if (!m.ok) { msg.textContent = (r && !r.ok) ? r.message : m.cause; msg.className = "resultat resultat-ko"; return m; }
          var d = jourChoisi.split("-");
          msg.textContent = r.vide ? "Rien de noté pour ce jour." : "Noté pour le " + d[2] + "/" + d[1] + ".";
          msg.className = "resultat resultat-ok";
          afficherAccueil();
          return { ok: true };
        });
      }));
      zone.appendChild(msg);
    }




    /* ---------- Sauvegarde ---------- */
    function majDerniereSauvegarde() {
      var z = $("derniere-sauvegarde");
      if (!z) return Promise.resolve();
      return stockage.lireCle("derniere_sauvegarde").then(function (iso) { z.textContent = texteDerniereSauvegarde(iso); });
    }
    /* Secours : téléchargement du fichier (lien « download »). */
    function telecharger(nom, texte) {
      if (deps.telecharger) return Promise.resolve(deps.telecharger(nom, texte));
      try {
        var url = win.URL.createObjectURL(new win.Blob([texte], { type: "application/json" }));
        var a = doc.createElement("a");
        a.href = url; a.download = nom; doc.body.appendChild(a); a.click(); doc.body.removeChild(a);
        win.setTimeout(function () { try { win.URL.revokeObjectURL(url); } catch (e) { /* rien */ } }, 60000);
        return Promise.resolve(true);
      } catch (e) { return Promise.resolve(false); }
    }
    function exporterSauvegarde() {
      var res = $("resultat-sauvegarde"), bt = $("bouton-sauvegarde");
      if (bt) bt.disabled = true;
      // un seul message à la fois sur la page : celui de la vérification s'efface
      var rv = $("resultat-verification"), le = $("liste-ecarts");
      if (rv) { rv.textContent = ""; rv.className = "resultat"; } if (le) vider(le);
      var fin = function (r) { if (bt) bt.disabled = false; return r; };
      var maintenant = deps.horloge ? deps.horloge() : new Date();
      return pret.then(function () { return chargerContrat(); }).then(function (c) {
        var sv = construireSauvegarde(stockage.lire(), maintenant);
        var vf = verifierFichier(c.validateur, "sauvegarde", sv, { bibliotheque: c.bibliotheque });
        if (!vf.ok) { if (res) afficherRefus(doc, res, vf, sv, presse); return fin(vf); }
        var nom = nomSauvegarde(maintenant), texte = JSON.stringify(sv, null, 2);
        return partagerFichier(nom, texte, { ok: "Sauvegarde exportée.", secours: "" }).then(function (p) {
          if (p.annule) return p;
          if (p.ok) return p;
          return telecharger(nom, texte).then(function (t) {
            return t ? { ok: true, message: "Fichier téléchargé. Range-le dans Fichiers." }
                     : { ok: false, message: "Export impossible. Réessaie plus tard." };
          });
        }).then(function (p) {
          var suite = p.ok ? stockage.marquerSauvegarde(maintenant) : Promise.resolve();
          return suite.then(function () {
            if (res) { vider(res); res.appendChild(el(doc, "p", p.ok ? "resultat resultat-ok" : "resultat resultat-ko", p.message)); }
            if (p.ok) { var za = $("alertes"); if (za) Array.prototype.slice.call(za.childNodes).forEach(function (n) { if (/Sauvegarde de plus/.test(n.textContent)) za.removeChild(n); }); }
            return majDerniereSauvegarde().then(function () { return fin(p); });
          });
        });
      });
    }
    var btSauv = $("bouton-sauvegarde");
    if (btSauv) btSauv.addEventListener("click", function () { exporterSauvegarde(); });



    /* ---------- Mise à jour (LOT 6) ----------
       Le service worker installe la nouvelle version d'un seul bloc (code, bibliothèque, contrat),
       puis attend. L'appli l'active quand elle est libre : ni séance en cours, ni import,
       ni restauration. Les données (IndexedDB) ne sont jamais touchées. */
    var operations = 0, restaurationOuverte = false, versionEnAttente = null;
    function appliLibre() { return operations === 0 && !restaurationOuverte && !((enCours && !enCours.resume) || aReprendre); }
    function appliquerMiseAJour() {
      if (!versionEnAttente || !appliLibre()) return false;
      var w = versionEnAttente; versionEnAttente = null;
      try { w.postMessage({ type: "activer" }); } catch (e) { /* rien */ }
      return true;
    }
    var swNav = deps.serviceWorker !== undefined ? deps.serviceWorker : (nav && nav.serviceWorker ? nav.serviceWorker : null);
    if (swNav && typeof swNav.register === "function") {
      var avaitControleur = !!swNav.controller, rechargee = false;
      swNav.addEventListener("controllerchange", function () {
        if (!avaitControleur || rechargee) { avaitControleur = true; return; } // première installation : rien à recharger
        rechargee = true;
        if (win.location && typeof win.location.reload === "function") win.location.reload();
      });
      Promise.resolve().then(function () { return swNav.register("sw.js"); }).then(function (reg) {
        function suivre(w) {
          if (!w) return;
          var pret2 = function () { if (w.state === "installed" && swNav.controller) { versionEnAttente = w; appliquerMiseAJour(); } };
          w.addEventListener("statechange", pret2); pret2();
        }
        if (reg.waiting && swNav.controller) { versionEnAttente = reg.waiting; appliquerMiseAJour(); }
        reg.addEventListener("updatefound", function () { suivre(reg.installing); });
        if (doc.addEventListener) doc.addEventListener("visibilitychange", function () {
          if (!doc.hidden) { try { reg.update(); } catch (e) { /* hors ligne */ } }
        });
      }, function () { /* pas de service worker : l'appli marche en ligne */ });
    }
    /* « Mise à jour installée : version X. », une seule fois après le passage. */
    function annoncerVersion() {
      return stockage.lireCle("version_vue").then(function (v) {
        if (v && v !== VERSION_APPLI) {
          var za = $("alertes");
          if (za) { var p = el(doc, "p", "alerte", "Mise à jour installée : version " + VERSION_APPLI + "."); p.id = "annonce-version"; za.insertBefore(p, za.firstChild); }
        }
        return v === VERSION_APPLI ? null : stockage.ecrireCle("version_vue", VERSION_APPLI);
      });
    }

    /* ---------- Restauration ---------- */
    var aRestaurer = null;
    function zoneRestaurer(ouverte) {
      var b = $("bloc-reglages"), z = $("zone-restaurer");
      restaurationOuverte = !!ouverte; // pas de mise à jour pendant une restauration
      if (!ouverte) appliquerMiseAJour();
      if (b) b.hidden = ouverte; if (z) z.hidden = !ouverte;
      aRestaurer = null;
      var d = $("detail-restauration"); if (d) vider(d);
      var f = $("fichier-restauration"); if (f) f.value = "";
    }
    function seanceEnCours() { return !!((enCours && !enCours.resume) || aReprendre); }
    /* Étape 1 : un fichier choisi → vérifié (modèle + règles), puis résumé et confirmation. */
    function preparerRestauration(texte) {
      var det = $("detail-restauration");
      if (det) vider(det);
      aRestaurer = null;
      var lu = lireSauvegarde(texte);
      if (!lu.ok) { if (det) afficherRefus(doc, det, lu, null, presse); return Promise.resolve(lu); }
      return chargerContrat().then(function (c) {
        var vf = verifierFichier(c.validateur, "sauvegarde", lu.doc, { bibliotheque: c.bibliotheque });
        if (!vf.ok) { if (det) afficherRefus(doc, det, vf, lu.doc, presse); return vf; }
        aRestaurer = lu.doc;
        if (det) {
          resumeSauvegarde(lu.doc).forEach(function (x) { det.appendChild(el(doc, "p", "reglage", x)); });
          if (seanceEnCours()) det.appendChild(el(doc, "p", "alerte", "Une séance est en cours. Elle sera perdue."));
          det.appendChild(el(doc, "p", "texte", "Tout sera remplacé. Tape REMPLACER, puis confirme."));
          var ch = el(doc, "input", "zone-effacer", "");
          ch.id = "saisie-remplacer"; ch.type = "text"; ch.autocomplete = "off"; ch.placeholder = "REMPLACER";
          det.appendChild(ch);
          det.appendChild(bouton("Remplacer mes données", "bouton-danger", function () { return restaurer(ch.value); }));
          var rf = el(doc, "p", "resultat", ""); rf.id = "refus-remplacer";
          det.appendChild(rf);
        }
        return { ok: true, resume: resumeSauvegarde(lu.doc), seance_en_cours: seanceEnCours() };
      });
    }
    /* Étape 2 : « REMPLACER » → tout remplacé en une transaction. */
    function restaurer(saisie) {
      var rf = $("refus-remplacer");
      if (!aRestaurer) return Promise.resolve(refusRestauration("illisible"));
      if (String(saisie || "").trim() !== "REMPLACER") {
        var r = refusRestauration("non_confirme");
        if (rf) { rf.textContent = r.cause + " " + r.correction; rf.className = "resultat resultat-ko"; }
        return Promise.resolve(r);
      }
      var d = aRestaurer;
      return stockage.modifier(function (e) { PARTIES.forEach(function (k) { e[k] = copie(d[k]); }); }).then(function (m) {
        if (!m.ok) { if (rf) { rf.textContent = m.cause + " " + (m.correction || ""); rf.className = "resultat resultat-ko"; } return m; }
        // l'ancienne séance en cours et les notes liées aux anciennes données sont oubliées
        enCours = null; aReprendre = null;
        return Promise.all(["seance_en_cours", "mentions_seances", "brouillons_bilan"].map(function (k) { return stockage.ecrireCle(k, null); })).then(function () {
          try { maintien.arreter(); } catch (e) { /* rien */ }
          zoneRestaurer(false);
          var e2 = String(d.exporte_le).slice(0, 10).split("-");
          var res = $("resultat-effacer");
          if (res) { res.textContent = "Données restaurées. Sauvegarde du " + e2[2] + "/" + e2[1] + "."; res.className = "resultat resultat-ok"; }
          var zt = $("taille-stockage"); if (zt) zt.textContent = texteTaille(stockage.tailleDonnees());
          afficherAccueil();
          return { ok: true };
        });
      });
    }
    var btOuvRest = $("ouvrir-restaurer");
    if (btOuvRest) btOuvRest.addEventListener("click", function () { zoneRestaurer(true); var r0 = $("resultat-effacer"); if (r0) r0.textContent = ""; });
    var btAnnRest = $("annuler-restaurer");
    if (btAnnRest) btAnnRest.addEventListener("click", function () { zoneRestaurer(false); });
    var champRest = $("fichier-restauration");
    if (champRest) champRest.addEventListener("change", function () {
      var f = champRest.files && champRest.files[0];
      var lire = f && typeof f.text === "function" ? f.text() : Promise.reject(new Error("illisible"));
      lire.then(preparerRestauration, function () { preparerRestauration(""); });
    });

    /* ---------- Bilan de la semaine ---------- */
    var bilanCourant = null; // { semaine, raisons, motLibre }
    function brouillonsBilan() { return stockage.lireCle("brouillons_bilan").then(function (x) { return x || {}; }); }
    function garderBrouillon() {
      return brouillonsBilan().then(function (b) {
        b[bilanCourant.semaine] = { raisons: bilanCourant.raisons, motLibre: bilanCourant.motLibre };
        return stockage.ecrireCle("brouillons_bilan", b);
      });
    }
    function afficherBilan(semaine) {
      var zone = $("zone-bilan"), etat = stockage.lire();
      if (!zone || !etat) return Promise.resolve(null);
      var maintenant = deps.horloge ? deps.horloge() : new Date();
      var sems = semainesMesures(maintenant);
      var sem = semaine || (bilanCourant && bilanCourant.semaine) || sems[0].semaine;
      return Promise.all([chargerContrat(), brouillonsBilan(), stockage.lireCle("mentions_seances")]).then(function (v) {
        var c = v[0], br = v[1][sem] || {}, mentions = v[2] || {}, exclues = [];
        bilanCourant = { semaine: sem, raisons: br.raisons || {}, motLibre: br.motLibre || "" };
        vider(zone);
        var cs = el(doc, "div", "choix choix-jour");
        sems.forEach(function (x) {
          cs.appendChild(bouton(x.libelle, x.semaine === sem ? "bouton-choix choisi" : "bouton-choix", function () { afficherBilan(x.semaine); }));
        });
        zone.appendChild(cs);
        var dates = texteSemaine(sem);
        zone.appendChild(el(doc, "p", "texte", dates.charAt(0).toUpperCase() + dates.slice(1) + "."));
        var ctxB = { bibliotheque: c.bibliotheque, maintenant: maintenant, raisons: bilanCourant.raisons, motLibre: bilanCourant.motLibre, mentions: mentions, exclues: exclues };
        var r = calculerBilan(etat, sem, ctxB);
        if (!r.ok) { // pas un fichier de Coach : message seul, sans « Copier pour Coach »
          var zr = el(doc, "div", "refus"); zone.appendChild(zr);
          zr.appendChild(el(doc, "p", "refus-cause", r.cause)); zr.appendChild(el(doc, "p", "refus-correction", r.correction));
          return r;
        }
        if (r.sansProgramme) zone.appendChild(el(doc, "p", "alerte", ECRAN_SANS_PROGRAMME));
        var suspecte = r.suspecte;
        // Résumé : la moyenne sans la pesée suspecte (aperçu) ou sans les pesées déjà exclues
        var vue = suspecte ? calculerBilan(etat, sem, Object.assign({}, ctxB, { exclues: exclues.concat([suspecte.date]) })) : r;
        resumeBilan(vue.bilan, !!suspecte).forEach(function (x) { zone.appendChild(el(doc, "p", "exercice-detail", x)); });
        if (suspecte) {
          zone.appendChild(el(doc, "p", "alerte", texteSuspecte(suspecte.date)));
        }
        if (r.bilan.seances_manquees.length) {
          zone.appendChild(bouton("Raisons des séances manquées", "bouton-secondaire", function () { afficherRaisonsBilan(r.bilan, etat); }));
        }
        var mot = el(doc, "textarea", "zone-mot", "");
        mot.id = "mot-libre"; mot.rows = 2; mot.placeholder = "Un mot pour Coach (facultatif)";
        mot.value = bilanCourant.motLibre;
        var compte = el(doc, "p", "consigne", "");
        compte.id = "compte-mot";
        var msg = el(doc, "div", "resultat-materiel");
        msg.id = "resultat-bilan";
        function majCompte() {
          var cm = composerCommentaire(r.mentions, mot.value);
          var n = Array.from(cm.texte || "").length;
          compte.textContent = cm.ok ? n + " sur 300 caractères." : cm.cause; // la correction s'affiche au partage
          compte.className = cm.ok ? "consigne" : "consigne resultat-ko";
        }
        mot.addEventListener("input", function () { bilanCourant.motLibre = mot.value; majCompte(); });
        mot.addEventListener("change", function () { garderBrouillon(); });
        zone.appendChild(mot);
        zone.appendChild(compte);
        function bilanFinal() {
          bilanCourant.motLibre = mot.value;
          return garderBrouillon().then(function () {
            var rf = calculerBilan(stockage.lire(), sem, { bibliotheque: c.bibliotheque, maintenant: deps.horloge ? deps.horloge() : new Date(), raisons: bilanCourant.raisons, motLibre: bilanCourant.motLibre, mentions: mentions, exclues: exclues });
            if (!rf.ok) return rf;
            if (!rf.commentaire.ok) return { ok: false, niveau: "appli", code: rf.commentaire.code, cause: rf.commentaire.cause, correction: rf.commentaire.correction };
            var vf = verifierFichier(c.validateur, "bilan", rf.bilan, { bibliotheque: c.bibliotheque });
            if (!vf.ok) { vf.bilan = rf.bilan; return vf; }
            return { ok: true, bilan: rf.bilan, texte: JSON.stringify(rf.bilan, null, 2) };
          });
        }
        function refuser(x) {
          vider(msg);
          if (x.code === "commentaire_trop_long" || x.code === "mentions_trop_longues") { // le compteur dit déjà pourquoi
            msg.appendChild(el(doc, "p", "resultat resultat-ko", x.correction)); return x;
          }
          afficherRefus(doc, msg, x, x.bilan || null, presse); return x;
        }
        if (suspecte) {
          /* Tant que la pesée suspecte n'est ni corrigée ni exclue : deux choix, pas d'envoi. */
          var dateS = suspecte.date;
          if (contient(joursCorrigeables(maintenant).map(function (j) { return j.date; }), dateS)) { // corrigeable : 7 derniers jours
            zone.appendChild(bouton("Ouvrir ce jour", "bouton-principal", function () {
              afficherAujourdhui(dateS); montrerPage("aujourdhui");
            }));
          }
          zone.appendChild(bouton("Envoyer sans cette pesée", "bouton-secondaire", function () {
            return stockage.modifier(function (e) { effacerPesee(e, dateS); }).then(function (mm) {
              if (!mm.ok) return mm;
              // la mention va en tête du mot libre de la semaine, modifiable
              var t = texteExclue(dateS), mot0 = (bilanCourant.motLibre || "").trim();
              if (mot0.indexOf(t) === -1) bilanCourant.motLibre = mot0 ? t + " " + mot0 : t;
              return garderBrouillon();
            }).then(function () { return afficherBilan(sem); });
          }));
          zone.appendChild(msg);
          majCompte();
          return r;
        }
        zone.appendChild(bouton("Partager le bilan", "bouton-principal", function () {
          return bilanFinal().then(function (x) {
            if (!x.ok) return refuser(x);
            return partagerFichier("ascend-bilan-" + sem + ".json", x.texte).then(function (p) {
              vider(msg);
              msg.appendChild(el(doc, "p", p.ok ? "resultat resultat-ok" : "resultat resultat-ko", p.message));
              return p;
            });
          });
        }));
        zone.appendChild(bouton("Copier pour Coach", "bouton-secondaire", function () {
          return bilanFinal().then(function (x) {
            if (!x.ok) return refuser(x);
            return copierTexte(x.texte, presse).then(function (cp) {
              vider(msg);
              msg.appendChild(el(doc, "p", cp.ok ? "resultat resultat-ok" : "resultat resultat-ko", cp.ok ? "Bilan copié. Colle-le chez Coach." : cp.message));
              return cp;
            });
          });
        }));
        zone.appendChild(msg);
        majCompte();
        return r;
      });
    }

    function afficherRaisonsBilan(b, etat) {
      var zone = $("zone-bilan");
      vider(zone);
      var prog = etat.programmes.filter(function (p) { return p.id === b.programme_id; })[0];
      zone.appendChild(el(doc, "p", "texte", "Pourquoi ces séances manquées ? (facultatif)"));
      var champs = b.seances_manquees.map(function (m) {
        var s = prog ? prog.seances.filter(function (x) { return x.id === m.seance_id; })[0] : null;
        zone.appendChild(el(doc, "p", "exercice-detail", s ? s.nom : m.seance_id));
        var c = el(doc, "input", "zone-effacer", "");
        c.type = "text"; c.maxLength = 120; c.value = bilanCourant.raisons[m.seance_id] || "";
        zone.appendChild(c);
        return [m.seance_id, c];
      });
      zone.appendChild(bouton("Enregistrer les raisons", "bouton-principal", function () {
        champs.forEach(function (x) { var v = x[1].value.trim(); if (v) bilanCourant.raisons[x[0]] = v; else delete bilanCourant.raisons[x[0]]; });
        return garderBrouillon().then(function () { return afficherBilan(bilanCourant.semaine); });
      }));
      zone.appendChild(bouton("Annuler", "bouton-secondaire", function () { return afficherBilan(bilanCourant.semaine); }));
    }

    /* Partage natif (feuille de partage de l'iPhone) d'un fichier ; secours : message. */
    function partagerFichier(nom, texte, textes) {
      textes = textes || { ok: "Bilan partagé.", secours: "Partage impossible ici. Utilise « Copier pour Coach »." };
      var n = deps.partage !== undefined ? deps.partage : (nav && typeof nav.share === "function" ? nav : null);
      var fichier = null;
      try { fichier = new win.File([texte], nom, { type: "application/json" }); } catch (e) { fichier = null; }
      if (!n || !fichier || (typeof n.canShare === "function" && !n.canShare({ files: [fichier] }))) {
        return Promise.resolve({ ok: false, impossible: true, message: textes.secours });
      }
      return Promise.resolve().then(function () { return n.share({ files: [fichier], title: nom }); }).then(function () {
        return { ok: true, message: textes.ok };
      }, function (e) {
        if (e && e.name === "AbortError") return { ok: false, annule: true, message: "Partage annulé." };
        return { ok: false, impossible: true, message: textes.secours };
      });
    }

    /* ---------- Mesures ---------- */
    var semaineChoisie = null, photoChoisie = false;
    function afficherMesures(semaine) {
      var zone = $("zone-mesures"), etat = stockage.lire();
      if (!zone || !etat) return;
      var maintenant = deps.horloge ? deps.horloge() : new Date();
      var sems = semainesMesures(maintenant);
      semaineChoisie = semaine || sems[0].semaine;
      var ligne = etat.mesures.filter(function (x) { return x.semaine === semaineChoisie; })[0] || {};
      photoChoisie = ligne.photo_faite === true;
      vider(zone);
      var cs = el(doc, "div", "choix choix-jour");
      sems.forEach(function (x) {
        cs.appendChild(bouton(x.libelle, x.semaine === semaineChoisie ? "bouton-choix choisi" : "bouton-choix", function () { afficherMesures(x.semaine); }));
      });
      zone.appendChild(cs);
      function champ(titre, consigne, valeur) {
        zone.appendChild(el(doc, "p", "texte", titre));
        var c = el(doc, "input", "champ-suivi", "");
        c.type = "text"; c.inputMode = "decimal"; c.autocomplete = "off";
        c.value = valeur !== undefined ? String(valeur).replace(".", ",") : "";
        zone.appendChild(c);
        zone.appendChild(el(doc, "p", "consigne", consigne));
        return c;
      }
      var ct = champ("Tour de taille (cm)", "Au nombril, ventre relâché.", ligne.tour_taille_cm);
      ct.id = "saisie-taille";
      var cb = champ("Tour de bras (cm)", "Bras droit, au plus large, relâché.", ligne.tour_bras_cm);
      cb.id = "saisie-bras";
      zone.appendChild(el(doc, "p", "texte", "Photo prise ?"));
      var cp = el(doc, "div", "choix");
      [["Oui", true], ["Non", false]].forEach(function (o) {
        cp.appendChild(bouton(o[0], photoChoisie === o[1] ? "bouton-choix choisi" : "bouton-choix", function () {
          photoChoisie = o[1];
          Array.prototype.forEach.call(cp.querySelectorAll("button"), function (x) {
            x.className = "bouton " + ((x.textContent === "Oui") === photoChoisie ? "bouton-choix choisi" : "bouton-choix");
          });
        }));
      });
      zone.appendChild(cp);
      zone.appendChild(el(doc, "p", "consigne", "La photo reste dans Photos."));
      var msg = el(doc, "p", "resultat", "");
      msg.id = "resultat-mesures";
      zone.appendChild(bouton("Enregistrer", "bouton-principal", function () {
        var lt = lireMesure(ct.value, "taille"), lb = lireMesure(cb.value, "bras");
        var refus = !lt.ok ? lt : !lb.ok ? lb : null;
        if (refus) { msg.textContent = refus.message; msg.className = "resultat resultat-ko"; return Promise.resolve(refus); }
        var r = null;
        return stockage.modifier(function (e) {
          r = noterMesures(e, semaineChoisie, { taille: lt.valeur, bras: lb.valeur, photo: photoChoisie }, maintenant);
          if (!r.ok) throw new Error(r.message);
        }).then(function (m) {
          if (!m.ok) { msg.textContent = (r && !r.ok) ? r.message : m.cause; msg.className = "resultat resultat-ko"; return m; }
          msg.textContent = r.vide ? "Rien de noté pour cette semaine." : "Mesures notées, " + texteSemaine(semaineChoisie) + ".";
          msg.className = "resultat resultat-ok";
          return { ok: true };
        });
      }));
      zone.appendChild(msg);
    }

    /* ---------- Mon matériel ---------- */
    var lieuMateriel = "maison";
    function jourMateriel() { return jourLocal(deps.horloge ? deps.horloge() : new Date()); }
    /* Enregistre un changement de matériel : profils vérifiés par le contrat, puis « Préviens Coach ». */
    function appliquerChangement(ch) {
      function refus(message, r) { // l'écran est redessiné (coche remise), puis le message
        return afficherMateriel().then(function () { var z = $("resultat-materiel"); if (z) { z.textContent = message; z.className = "resultat resultat-ko"; } return r; });
      }
      return chargerContrat().then(function (c) {
        var e = stockage.lire(), r = changerMateriel(e, ch, jourMateriel());
        if (!r.ok) return refus(r.message, r);
        var vf = verifierFichier(c.validateur, "profils", e.materiel, { bibliotheque: c.bibliotheque });
        if (!vf.ok) return refus(vf.cause, vf);
        return stockage.modifier(function (x) { x.materiel = e.materiel; x.reglages.braingain_confirme = e.reglages.braingain_confirme; })
          .then(function (m) {
            if (!m.ok) return refus(m.cause, m);
            return stockage.ecrireCle("materiel_a_signaler", true).then(function () { return afficherMateriel(); }).then(function () { return m; });
          });
      });
    }

    function afficherMateriel() {
      var zone = $("zone-materiel"), etat = stockage.lire();
      if (!zone || !etat) return Promise.resolve();
      var jour = jourMateriel();
      return stockage.lireCle("materiel_a_signaler").then(function (signaler) {
        vider(zone);
        var cl = el(doc, "div", "choix choix-jour");
        LIEUX_MATERIEL.forEach(function (L) {
          cl.appendChild(bouton(L[1], L[0] === lieuMateriel ? "bouton-choix choisi" : "bouton-choix", function () { lieuMateriel = L[0]; afficherMateriel(); }));
        });
        zone.appendChild(cl);
        var inv = inventaire(etat, lieuMateriel);
        OBJETS_MATERIEL.forEach(function (o) {
          if (o.lieux && !contient(o.lieux, lieuMateriel)) return;
          var simple = o.genre === "seul" || o.genre === "drapeau"; // sans réglage : deux par ligne
          var x = inv[o.id], ligne = el(doc, "div", "ligne-objet");
          if (simple) ligne.className = "ligne-objet ligne-simple";
          var lab = el(doc, "label", "case", ""), cb = el(doc, "input", "case-objet", "");
          cb.type = "checkbox"; cb.checked = !!x.a; cb.value = o.id;
          lab.appendChild(cb); lab.appendChild(doc.createTextNode(" " + o.nom));
          ligne.appendChild(lab);
          if (o.id === ID_BRAINGAIN) {
            var avant = jour < DATE_BRAINGAIN;
            cb.disabled = avant;
            if (avant) ligne.appendChild(el(doc, "p", "consigne", MESSAGES_INVENTAIRE.braingain_date));
            cb.addEventListener("change", function () {
              if (x.etat === "confirme") return appliquerChangement({ lieu: "maison", objet: ID_BRAINGAIN, action: "objet" });
              var suite = x.etat === "absent" ? appliquerChangement({ lieu: "maison", objet: ID_BRAINGAIN, action: "objet" }) : Promise.resolve({ ok: true });
              return suite.then(function (r) { if (r && r.ok !== false) afficherBraingain(); });
            });
            if (x.etat === "confirme") ligne.appendChild(bouton("Charges : " + x.charges.length + " sur " + CHARGES_BRAINGAIN.length, "bouton-choix", function () { afficherBraingain(); }));
          } else {
            cb.addEventListener("change", function () { return appliquerChangement({ lieu: lieuMateriel, objet: o.id, action: "objet" }); });
            var reglages = null;
            if (x.a && o.id === "halteres_vis") reglages = objetsDepart().halteres_vis.charges_kg.map(function (c) { return [c, texteKg(c), contient(x.charges, c), "charge"]; });
            if (x.a && o.id === "banc") reglages = POSITIONS_BANC.map(function (b) { return [b[0], b[1], contient(x.positions, b[0]), "position"]; });
            if (reglages) {
              var ch = el(doc, "div", "choix choix-reglage");
              reglages.forEach(function (rg) {
                ch.appendChild(bouton(rg[1], rg[2] ? "bouton-choix choisi" : "bouton-choix", function () { return appliquerChangement({ lieu: lieuMateriel, objet: o.id, action: rg[3], valeur: rg[0] }); }));
              });
              ligne.appendChild(ch);
            }
          }
          zone.appendChild(ligne);
        });
        var res = el(doc, "p", "resultat", ""); res.id = "resultat-materiel";
        zone.appendChild(res);
        if (signaler) {
          var sg = el(doc, "div", "ligne-charge");
          sg.appendChild(el(doc, "p", "alerte", "Matériel changé. Préviens Coach."));
          sg.appendChild(bouton("Copier pour Coach", "bouton-secondaire", function () {
            return copierTexte(texteMateriel(stockage.lire(), jourMateriel()), presse).then(function (cp) {
              if (!cp.ok) { res.textContent = cp.message; res.className = "resultat resultat-ko"; return cp; }
              return stockage.ecrireCle("materiel_a_signaler", false).then(function () {
                return afficherMateriel().then(function () { var r2 = $("resultat-materiel"); if (r2) { r2.textContent = "Copié. Colle-le chez Coach."; r2.className = "resultat resultat-ok"; } return cp; });
              });
            });
          }));
          zone.appendChild(sg);
        }
      });
    }

    /* BRAINGAIN : à confirmer (15 cases, puis « Confirmer ») ou confirmés (15 charges à cocher). */
    function afficherBraingain() {
      var zone = $("zone-materiel"), etat = stockage.lire();
      if (!zone || !etat) return;
      var inv = inventaire(etat, "maison"), x = inv[ID_BRAINGAIN];
      vider(zone);
      zone.appendChild(el(doc, "p", "exercice-nom", "Haltères BRAINGAIN"));
      var res = el(doc, "p", "resultat", ""); res.id = "resultat-materiel";
      var liste = el(doc, "div", "liste-charges");
      if (x.etat !== "confirme") {
        zone.appendChild(el(doc, "p", "consigne", "Teste chaque charge des BRAINGAIN."));
        zone.appendChild(el(doc, "p", "consigne", "Coche celles qui se règlent bien."));
        var cases = CHARGES_BRAINGAIN.map(function (c) {
          var l = el(doc, "label", "case", ""), cb = el(doc, "input", "case-charge", "");
          cb.type = "checkbox"; cb.value = String(c);
          l.appendChild(cb); l.appendChild(doc.createTextNode(" " + texteKg(c)));
          liste.appendChild(l); return cb;
        });
        zone.appendChild(liste);
        zone.appendChild(bouton("Confirmer les charges cochées", "bouton-principal", function () {
          var cochees = cases.filter(function (c) { return c.checked; }).map(function (c) { return Number(c.value); });
          return confirmerBraingain(stockage, cochees, jourMateriel()).then(function (r) {
            if (!r.ok) { res.textContent = r.cause + " " + r.correction; res.className = "resultat resultat-ko"; return r; }
            return stockage.ecrireCle("materiel_a_signaler", true).then(function () { afficherMateriel(); return r; });
          });
        }));
      } else {
        CHARGES_BRAINGAIN.forEach(function (c) {
          liste.appendChild(bouton(texteKg(c), contient(x.charges, c) ? "bouton-choix choisi" : "bouton-choix", function () {
            return appliquerChangement({ lieu: "maison", objet: ID_BRAINGAIN, action: "charge", valeur: c }).then(function (r) { if (r && r.ok !== false) afficherBraingain(); });
          }));
        });
        zone.appendChild(liste);
      }
      zone.appendChild(res);
      zone.appendChild(bouton(x.etat === "confirme" ? "Terminé" : "Annuler", "bouton-secondaire", function () { afficherMateriel(); }));
    }

    function commencer(seanceId) {
      return pret.then(function () { return chargerContrat(); }).then(function (c) {
        var etat = stockage.lire();
        var prog = etat.programmes.filter(function (p) { return p.id === etat.reglages.programme_actif; })[0];
        var d = construireDeroule(prog, seanceId, c.bibliotheque);
        var profil = etat.materiel.profils.filter(function (p) { return p.id === d.seance.profil; })[0];
        enCours = { deroule: d, etat: nouvelleSeance(d, (deps.horloge ? deps.horloge() : new Date()).toISOString()), profil: profil };
        aReprendre = null;
        bip.preparer(); // geste de l'utilisateur : le son est autorisé
        refusVu = false;
        return enregistrerSeance().then(function () { return maintien.demarrer(); }).then(function () { afficherEcran(); return enCours; });
      });
    }

    function bouton(texte, classe, action) {
      var b = el(doc, "button", "bouton " + classe, texte);
      b.type = "button";
      b.addEventListener("click", action);
      return b;
    }


    /* Saisie : gros − et +, et le chiffre lui-même, qui ouvre le pavé numérique de l'iPhone. */
    function creerSaisie(conteneur, etape, depart) {
      var z = el(doc, "div", "saisie");
      var champ = el(doc, "input", "saisie-valeur");
      champ.id = "saisie-valeur";
      champ.type = "text";
      champ.inputMode = "numeric";
      champ.pattern = "[0-9]*";
      champ.autocomplete = "off";
      champ.value = String(depart);
      var pas = etape.type === "exercice" && etape.mesure === "duree" ? 5 : 1, max = borneMax(etape);
      var lire = function () { var c = controlerSaisie(champ.value, etape); return c.ok ? c.valeur : depart; };
      var erreur = el(doc, "p", "saisie-erreur", "");
      z.appendChild(bouton("−", "bouton-saisie", function () { champ.value = String(Math.max(0, lire() - pas)); erreur.textContent = ""; }));
      z.appendChild(champ);
      z.appendChild(bouton("+", "bouton-saisie", function () { champ.value = String(Math.min(max, lire() + pas)); erreur.textContent = ""; }));
      conteneur.appendChild(z);
      conteneur.appendChild(erreur);
      return { champ: champ, erreur: erreur };
    }

    function validerSaisie(etape, s) {
      var c = controlerSaisie(s.champ.value, etape);
      if (!c.ok) { s.erreur.textContent = c.message; return Promise.resolve({ ok: false, message: c.message }); }
      validerTour(enCours.deroule, enCours.etat, c.valeur);
      return enregistrerSeance().then(afficherEcran).then(function () { return { ok: true }; });
    }

    /* Exercice en durée : « avant » (pas de chrono), « pendant », « apres » (chrono arrêté ou fini). */
    function phaseDuree(e) {
      var ch = enCours.etat.chrono;
      if (!ch || ch.index !== enCours.etat.index) return "avant";
      return ch.arret ? "apres" : "pendant";
    }
    function arreterChrono(e, arretMs) {
      var ch = enCours.etat.chrono;
      ch.arret = Math.min(arretMs, ch.debut + dureeTotaleMs(e));
      ch.faite = dureeFaite(e, ch.debut, ch.arret);
      return enregistrerSeance().then(afficherEcran);
    }

    function afficherEcran() {
      var acc = $("accueil"), ecr = $("ecran-seance");
      if (!ecr || !enCours) return;
      if (acc) acc.hidden = true;
      ecr.hidden = false;
      vider(ecr);
      zoneChrono = null;
      var c = ecranCourant(enCours.deroule, enCours.etat), e = c.etape;
      if (!enCours.resume) {
        var ind = el(doc, "p", "indicateur-ecran", "");
        ind.id = "indicateur-ecran";
        ecr.appendChild(ind);
        majIndicateur();
        if (maintien.etat() === "aucun" && e.type === "debut") {
          var av = el(doc, "div", "avertissement");
          AVERTISSEMENT_ECRAN.forEach(function (x) { av.appendChild(el(doc, "p", "consigne", x)); });
          ecr.appendChild(av);
        }
      }
      ecr.appendChild(el(doc, "p", "seance-progression", "Écran " + c.rang + " sur " + c.total));
      var actions = el(doc, "div", "barre-actions");

      if (e.type === "debut") {
        ecr.appendChild(el(doc, "h2", "seance-titre", e.nom));
        if (e.decharge) ecr.appendChild(el(doc, "p", "alerte", "Semaine allégée."));
        ecr.appendChild(el(doc, "p", "texte", e.intention));
        ecr.appendChild(el(doc, "p", "exercice-detail", "But : battre " + e.but_records + " records."));
        if (e.ce_qui_change.length) {
          var encadre = el(doc, "div", "encadre");
          encadre.appendChild(el(doc, "p", "carte-titre", "Ce qui change"));
          e.ce_qui_change.forEach(function (x) { encadre.appendChild(el(doc, "p", "consigne", "★ " + x)); });
          ecr.appendChild(encadre);
        }
        e.rappels.forEach(function (x) { ecr.appendChild(el(doc, "p", "consigne", x)); });
        actions.appendChild(bouton("Commencer", "bouton-principal", function () { avancer(enCours.deroule, enCours.etat); enregistrerSeance(); afficherEcran(); }));
      } else if (e.type === "reglage") {
        ecr.appendChild(el(doc, "h2", "seance-titre", "Réglage"));
        e.consignes.forEach(function (x) { ecr.appendChild(el(doc, "p", "consigne", x)); });
        actions.appendChild(bouton("Prêt", "bouton-principal", function () { avancer(enCours.deroule, enCours.etat); enregistrerSeance(); afficherEcran(); }));
      } else if (e.type === "exercice") {
        ecr.appendChild(el(doc, "h2", "exercice-nom", (e.change ? "★ " : "") + e.nom));
        if (e.note_change) ecr.appendChild(el(doc, "p", "exercice-note", e.note_change));
        ecr.appendChild(el(doc, "p", "exercice-detail", "Tour " + e.tour + " sur " + e.tours + (e.nombre > 1 ? " · exercice " + e.position + " sur " + e.nombre : "")));
        ecr.appendChild(el(doc, "p", "exercice-cible", texteCible(e)));
        if (e.le_plus_possible) ecr.appendChild(el(doc, "p", "exercice-lpp", "Le plus possible."));
        if (e.methode && e.methode.type === "descente_lente") ecr.appendChild(el(doc, "p", "methode-consigne", texteDescente(e.methode)));
        if (e.methode && e.methode.type !== "descente_lente") ecr.appendChild(el(doc, "p", "methode-consigne", "Puis : " + TEXTES_METHODE[e.methode.type === "pause_courte" ? "pause" : e.methode.type === "tenue_position" ? "tenue" : "charge_baissee"]));
        ecr.appendChild(el(doc, "p", "exercice-detail", texteCharge(e, enCours.profil)));
        if (e.record_connu && e.record_connu.meilleur_tour) ecr.appendChild(el(doc, "p", "exercice-detail", "Record : " + e.record_connu.meilleur_tour + " sur un tour."));
        e.consignes.forEach(function (x) { ecr.appendChild(el(doc, "p", "consigne", x)); });
        var etapeDuree = e.mesure === "duree" ? phaseDuree(e) : null;
        if (etapeDuree === "avant") {
          /* Avant : la durée prévue en grand (cible), un seul bouton principal. */
          actions.appendChild(bouton("Démarrer le chrono", "bouton-principal", function () {
            enCours.etat.chrono = { index: enCours.etat.index, debut: maintenantMs(), bips: 0 };
            bip.preparer();
            return enregistrerSeance().then(afficherEcran);
          }));
          actions.appendChild(bouton("Valider sans chrono", "lien-discret", function () {
            validerTour(enCours.deroule, enCours.etat, valeurAffichee(e, enCours.etat));
            return enregistrerSeance().then(afficherEcran);
          }));
        } else if (etapeDuree === "pendant") {
          /* Pendant : le chrono, et « Arrêter le chrono ». */
          zoneChrono = el(doc, "p", "chrono", "");
          zoneChrono.id = "chrono";
          ecr.appendChild(zoneChrono);
          actions.appendChild(bouton("Arrêter le chrono", "bouton-principal", function () { return arreterChrono(e, maintenantMs()); }));
          tic();
        } else {
          /* Après (ou exercice en fois) : la valeur pré-remplie, − / +, « Valider ». */
          var depart = etapeDuree === "apres" ? enCours.etat.chrono.faite : valeurAffichee(e, enCours.etat);
          var sx = creerSaisie(ecr, e, depart);
          actions.appendChild(bouton("Valider", "bouton-principal", function () { return validerSaisie(e, sx); }));
        }
        if (etapeDuree !== "pendant") {
          actions.appendChild(bouton("Passer", "bouton-secondaire", function () { afficherRaisons(ecr); }));
          actions.appendChild(bouton("Douleur", "bouton-secondaire", function () { afficherZones(ecr); }));
        }
      } else if (e.type === "methode") {
        ecr.appendChild(el(doc, "h2", "exercice-nom", e.nom));
        ecr.appendChild(el(doc, "p", "exercice-detail", "Tour " + e.tour + " sur " + e.tours + (e.reprises > 1 ? " · reprise " + e.reprise + " sur " + e.reprises : "")));
        ecr.appendChild(el(doc, "p", "methode-consigne", TEXTES_METHODE[e.methode]));
        if (e.methode === "charge_baissee" || e.methode === "reprise") {
          ecr.appendChild(el(doc, "p", "exercice-detail", texteCharge(e, enCours.profil)));
          ecr.appendChild(el(doc, "p", e.cible_apres === "le_plus_possible" ? "exercice-lpp" : "exercice-cible",
            e.cible_apres === "le_plus_possible" ? "Le plus possible." : e.cible_apres + " fois"));
          var sxm = creerSaisie(ecr, e, valeurAffichee(e, enCours.etat));
          actions.appendChild(bouton("Valider", "bouton-principal", function () { return validerSaisie(e, sxm); }));
        } else {
          if (e.methode === "tenue") ecr.appendChild(el(doc, "p", "consigne", e.position));
          if (enCours.etat.methode_index !== enCours.etat.index || !enCours.etat.methode_fin) {
            enCours.etat.methode_index = enCours.etat.index;
            enCours.etat.methode_fin = maintenantMs() + e.duree_s * 1000;
            enCours.etat.methode_bip = false;
            enregistrerSeance();
          }
          zoneChrono = el(doc, "p", "chrono", "");
          zoneChrono.id = "chrono";
          ecr.appendChild(zoneChrono);
          actions.appendChild(bouton("Continuer", "bouton-principal", function () { avancer(enCours.deroule, enCours.etat); enregistrerSeance(); afficherEcran(); }));
          tic();
        }
      } else if (e.type === "repos") {
        ecr.appendChild(el(doc, "h2", "seance-titre", "Repos"));
        if (enCours.etat.repos_index !== enCours.etat.index || !enCours.etat.repos_fin) {
          enCours.etat.repos_index = enCours.etat.index;
          enCours.etat.repos_fin = maintenantMs() + e.duree_s * 1000;
          enCours.etat.repos_bip = false;
          enCours.etat.repos_avance = false;
          enregistrerSeance();
        }
        zoneChrono = el(doc, "p", "chrono", "");
        zoneChrono.id = "chrono";
        ecr.appendChild(zoneChrono);
        (e.reglage_suivant || []).forEach(function (x) { ecr.appendChild(el(doc, "p", "consigne", x)); });
        actions.appendChild(bouton("Continuer", "bouton-principal", function () { avancer(enCours.deroule, enCours.etat); enregistrerSeance(); afficherEcran(); }));
        tic();
      } else if (e.type === "reste") {
        ecr.appendChild(el(doc, "h2", "exercice-nom", e.nom));
        ecr.appendChild(el(doc, "p", "seance-titre", "Il t'en restait combien ?"));
        var zr = el(doc, "div", "choix");
        CHOIX_RESTE.forEach(function (cx) {
          zr.appendChild(bouton(cx[0], "bouton-choix", function () {
            noterReste(enCours.deroule, enCours.etat, cx[1]);
            return enregistrerSeance().then(afficherEcran);
          }));
        });
        ecr.appendChild(zr);
      } else if (e.type === "fin") {
        if (enCours.resume) { afficherResume(ecr, actions); ecr.appendChild(actions); return; }
        ecr.appendChild(el(doc, "h2", "seance-titre", "Fin de séance"));
        if (enCours.etat.arretee) ecr.appendChild(el(doc, "p", "alerte", "Séance arrêtée. Ce qui est fait est gardé."));
        var notes = { difficulte: enCours.etat.difficulte || null, j_ai_aime: enCours.etat.j_ai_aime || null };
        [["difficulte", "Difficulté (1 facile, 5 très dur)"], ["j_ai_aime", "J'ai aimé (1 à 5)"]].forEach(function (q) {
          ecr.appendChild(el(doc, "p", "texte", q[1]));
          var z = el(doc, "div", "choix");
          [1, 2, 3, 4, 5].forEach(function (n) {
            var b = bouton(String(n), notes[q[0]] === n ? "bouton-choix choisi" : "bouton-choix", function () {
              enCours.etat[q[0]] = n;
              return enregistrerSeance().then(afficherEcran);
            });
            z.appendChild(b);
          });
          ecr.appendChild(z);
        });
        var term = bouton("Terminer", "bouton-principal", function () { return terminer(); });
        term.disabled = !(notes.difficulte && notes.j_ai_aime);
        actions.appendChild(term);
      }
      var chronoEnCours = e.type === "exercice" && e.mesure === "duree" && phaseDuree(e) === "pendant";
      if (e.type !== "fin" && !chronoEnCours) actions.appendChild(bouton("Arrêter la séance", "bouton-secondaire", function () { afficherArret(ecr); }));
      if (!chronoEnCours) actions.appendChild(bouton("Retour", "bouton-secondaire", function () {
        if (c.rang === 1) { afficherAccueil(); return; }
        retour(enCours.deroule, enCours.etat);
        return enregistrerSeance().then(afficherEcran);
      }));
      ecr.appendChild(actions);
    }


    /* Mise à jour du chrono affiché (appelée 4 fois par seconde, et au retour au premier plan). */
    function tic() {
      if (!enCours || !zoneChrono) return null;
      var e = enCours.deroule.etapes[enCours.etat.index], st = enCours.etat;
      if (e.type === "repos") {
        var reste = secondesRestantes(st.repos_fin, maintenantMs());
        zoneChrono.textContent = reste + " s";
        zoneChrono.className = reste === 0 ? "chrono chrono-fini" : "chrono";
        if (reste === 0 && !st.repos_bip) { st.repos_bip = true; st.repos_avance = true; bip.jouer("fin"); enregistrerSeance(); }
        else if (reste > 0 && reste <= AVANCE_REPOS_S && e.duree_s > REPOS_SANS_AVANCE_S && !st.repos_avance) {
          st.repos_avance = true; bip.jouer("court"); enregistrerSeance();
        }
        return { reste: reste };
      }
      if (e.type === "methode" && (e.methode === "pause" || e.methode === "tenue")) {
        var rm = secondesRestantes(st.methode_fin, maintenantMs());
        zoneChrono.textContent = rm + " s";
        zoneChrono.className = rm === 0 ? "chrono chrono-fini" : "chrono";
        if (rm === 0 && !st.methode_bip) { st.methode_bip = true; bip.jouer(e.methode === "pause" ? "court" : "fin"); enregistrerSeance(); }
        return { reste: rm };
      }
      if (e.type === "exercice" && e.mesure === "duree") {
        var ch = st.chrono;
        if (!ch || ch.index !== st.index) { zoneChrono.textContent = e.cible + " s"; zoneChrono.className = "chrono"; return { reste: e.cible, attente: true }; }
        if (ch.arret) return { reste: 0, fini: true, faite: ch.faite };
        var phases = phasesDuree(e), etatC = etatChrono(phases, ch.debut, maintenantMs());
        var enPrep = !etatC.fini && phases[etatC.phase].preparation;
        zoneChrono.textContent = enPrep ? TEXTE_PREPARATION + " " + etatC.reste + " s"
          : (etatC.nom ? etatC.nom + " : " : "") + etatC.reste + " s";
        zoneChrono.className = etatC.fini ? "chrono chrono-fini" : "chrono";
        /* un bip à la fin de chaque phase : court après une mise en position, de fin après un effort.
           Après une absence, seul le dernier bip dû sonne. */
        if (etatC.finies > ch.bips) {
          var derniere = phases[etatC.finies - 1];
          ch.bips = etatC.finies;
          bip.jouer(derniere.preparation ? "court" : "fin");
          enregistrerSeance();
        }
        if (etatC.fini && !ch.arret) arreterChrono(e, ch.debut + dureeTotaleMs(e)); // fin du chrono : écran « après »
        return etatC;
      }
      return null;
    }
    if (deps.sansMinuterie !== true && typeof win.setInterval === "function") win.setInterval(tic, 250);
    if (doc.addEventListener) doc.addEventListener("visibilitychange", function () {
      if (!doc.hidden) { tic(); if (enCours && !enCours.resume) maintien.auRetour(); majRappel(); } // nouveau jour : rappel à jour
    });



    /* Question (passer, douleur, arrêter) : remplace l'écran, pour tenir sans défiler. */
    function panneau(ecr) {
      vider(ecr);
      zoneChrono = null;
      var e = enCours.deroule.etapes[enCours.etat.index];
      if (e.nom) ecr.appendChild(el(doc, "h2", "exercice-nom", e.nom));
    }

    function afficherArret(ecr) {
      panneau(ecr);
      var q = el(doc, "div", "question");
      q.appendChild(el(doc, "p", "question-texte", QUESTION_ARRET));
      q.appendChild(bouton("Arrêter", "bouton-principal", function () {
        arreterSeance(enCours.deroule, enCours.etat);
        return enregistrerSeance().then(afficherEcran);
      }));
      q.appendChild(bouton("Continuer la séance", "bouton-secondaire", function () { afficherEcran(); }));
      ecr.appendChild(q);
    }

    function afficherZones(ecr) {
      panneau(ecr);
      var z = el(doc, "div", "raisons");
      z.appendChild(el(doc, "p", "texte", "Où as-tu mal ?"));
      z.appendChild(el(doc, "p", "consigne", TEXTE_DOULEUR));
      ZONES_DOULEUR.forEach(function (zz) {
        z.appendChild(bouton(zz[0], "bouton-secondaire", function () {
          douleur(enCours.deroule, enCours.etat, zz[1]);
          return enregistrerSeance().then(afficherEcran);
        }));
      });
      ecr.appendChild(z);
      ecr.appendChild(bouton("Annuler", "bouton-secondaire", function () { afficherEcran(); }));
    }

    /* Fin : séance faite enregistrée dans l'historique, records mis à jour, séance en cours effacée. */
    function terminer() {
      var etat = stockage.lire();
      var prog = etat.programmes.filter(function (p) { return p.id === enCours.etat.programme_id; })[0];
      return chargerContrat().then(function (c) {
        var r = terminerSeance(enCours.deroule, enCours.etat, {
          maintenant: deps.horloge ? deps.horloge() : new Date(),
          difficulte: enCours.etat.difficulte, j_ai_aime: enCours.etat.j_ai_aime,
          coupures_ecran: maintien.coupures(),
          records: etat.records, programme: prog, bibliotheque: c.bibliotheque, historique: etat.historique
        });
        enCours.refuse = refusVu;
        var mentionsFin = mentionsSeance(enCours.deroule, enCours.etat);
        return maintien.arreter().then(function () {
          return stockage.lireCle("mentions_seances").then(function (toutes) {
            toutes = toutes || {};
            if (mentionsFin.length) toutes[r.seance.date + "|" + r.seance.seance_id] = mentionsFin;
            return stockage.ecrireCle("mentions_seances", toutes);
          });
        }).then(function () {
          return stockage.modifier(function (e) {
            e.historique.push(r.seance);
            e.records = r.records;
          });
        }).then(function (m) {
          if (!m.ok) return m;
          enCours.resume = r.seance;
          return stockage.ecrireCle("seance_en_cours", null).then(function () { afficherEcran(); return { ok: true, seance: r.seance }; });
        });
      });
    }

    function afficherResume(ecr, actions) {
      ecr.appendChild(el(doc, "h2", "seance-titre", "Séance terminée."));
      texteBilanSeance(enCours.resume).forEach(function (l) { ecr.appendChild(el(doc, "p", "exercice-detail", l)); });
      ecr.appendChild(el(doc, "p", "exercice-detail", texteEcranReste(enCours.resume.coupures_ecran, enCours.refuse)));
      actions.appendChild(bouton("Retour à l'accueil", "bouton-principal", function () { enCours = null; afficherAccueil(); }));
    }

    function afficherRaisons(ecr) {
      panneau(ecr);
      var z = el(doc, "div", "raisons");
      z.appendChild(el(doc, "p", "texte", "Pourquoi passer cet exercice ?"));
      RAISONS_PASSER.forEach(function (r) {
        z.appendChild(bouton(r, "bouton-secondaire", function () {
          passer(enCours.deroule, enCours.etat, r);
          return enregistrerSeance().then(afficherEcran);
        }));
      });
      ecr.appendChild(z);
      ecr.appendChild(bouton("Annuler", "bouton-secondaire", function () { afficherEcran(); }));
    }

    /* « Effacer toutes les données » : saisie « EFFACER », puis base recréée vide. */
    function zoneEffacer(ouverte) {
      var b = $("bloc-reglages"), z = $("zone-effacer"), rf = $("refus-effacer"), ch = $("saisie-effacer");
      if (b) b.hidden = ouverte; if (z) z.hidden = !ouverte;
      if (rf) rf.textContent = ""; if (ch) ch.value = "";
      if (ouverte) { var r0 = $("resultat-effacer"); if (r0) r0.textContent = ""; }
    }
    function effacer() {
      var champ = $("saisie-effacer"), refus = $("refus-effacer"), res = $("resultat-effacer"), bt = $("bouton-effacer");
      if (bt) bt.disabled = true;
      var fin = function (r) { if (bt) bt.disabled = false; return r; };
      return stockage.effacerTout(champ ? champ.value.trim() : "").then(function (r) {
        if (!r.ok) {
          if (refus) { refus.textContent = r.cause + " " + r.correction; refus.className = "resultat resultat-ko"; }
          return fin(r);
        }
        zoneEffacer(false);
        enCours = null; aReprendre = null; cacheContrat = null;
        try { maintien.arreter(); } catch (e) { /* rien */ }
        return stockage.charger().then(function (c) {
          if (res) { res.textContent = c.ok ? "Données effacées. L'appli repart de zéro." : c.cause + " " + c.correction; res.className = "resultat " + (c.ok ? "resultat-ok" : "resultat-ko"); }
          var zt = $("taille-stockage"); if (zt) zt.textContent = texteTaille(stockage.tailleDonnees());
          var ze = $("etat-stockage"); if (ze && c.ok) ze.textContent = "Premier lancement : données créées.";
          var za = $("alertes"); if (za) vider(za);
          afficherAccueil();
          return fin({ ok: c.ok });
        });
      });
    }
    var btEff = $("bouton-effacer");
    if (btEff) btEff.addEventListener("click", function () { effacer(); });
    var btOuvEff = $("ouvrir-effacer");
    if (btOuvEff) btOuvEff.addEventListener("click", function () { zoneEffacer(true); });
    var btAnnEff = $("annuler-effacer");
    if (btAnnEff) btAnnEff.addEventListener("click", function () { zoneEffacer(false); });

    var btVerif = $("lancer-verification");
    if (btVerif) btVerif.addEventListener("click", function () { lancerVerification(); });

    pret.then(function (r) {
      if (!r || !r.ok) return r;
      majDerniereSauvegarde();
      annoncerVersion();
      return stockage.lireCle("seance_en_cours").then(function (st) {
        if (st && !enCours) aReprendre = st;
        afficherAccueil();
      }, function () { afficherAccueil(); });
    });

    return { stockage: stockage, pret: pret, lancerVerification: lancerVerification, importer: importer, lireFichier: lireFichier,
             commencer: commencer, reprendre: reprendre, appliLibre: function () { return appliLibre(); }, versionEnAttente: function () { return versionEnAttente; }, effacer: effacer, afficherAujourdhui: afficherAujourdhui, afficherMesures: afficherMesures, afficherBilan: afficherBilan, exporterSauvegarde: exporterSauvegarde, preparerRestauration: preparerRestauration, restaurer: restaurer, afficherAccueil: afficherAccueil, enCours: function () { return enCours; }, tic: tic, maintien: maintien };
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
    secondesRestantes: secondesRestantes,
    phasesDuree: phasesDuree,
    etatChrono: etatChrono,
    wavBip: wavBip,
    SONS: SONS,
    TEXTE_PREPARATION: TEXTE_PREPARATION,
    creerBip: creerBip,
    mentionsPasses: mentionsPasses,
    composerCommentaire: composerCommentaire,
    MAX_COMMENTAIRE: MAX_COMMENTAIRE,
    RAISONS_PASSER: RAISONS_PASSER,
    nouvelleSeance: nouvelleSeance,
    ecransVisibles: ecransVisibles,
    ecranCourant: ecranCourant,
    valeurAffichee: valeurAffichee,
    validerTour: validerTour,
    retour: retour,
    passer: passer,
    exercicesFaits: exercicesFaits,
    texteCharge: texteCharge,
    texteCible: texteCible,
    texteProfil: texteProfil,
    inventaire: inventaire,
    changerMateriel: changerMateriel,
    texteMateriel: texteMateriel,
    MESSAGES_INVENTAIRE: MESSAGES_INVENTAIRE,
    joursCorrigeables: joursCorrigeables,
    lirePoids: lirePoids,
    rappelSuivi: rappelSuivi,
    semainesMesures: semainesMesures,
    texteSemaine: texteSemaine,
    lundiSemaine: lundiSemaine,
    dateHeureLocale: dateHeureLocale,
    calculerBilan: calculerBilan,
    peseeSuspecte: peseeSuspecte,
    construireSauvegarde: construireSauvegarde,
    lireSauvegarde: lireSauvegarde,
    resumeSauvegarde: resumeSauvegarde,
    nomSauvegarde: nomSauvegarde,
    texteDerniereSauvegarde: texteDerniereSauvegarde,
    texteSuspecte: texteSuspecte,
    texteExclue: texteExclue,
    MENTION_SANS_PROGRAMME: MENTION_SANS_PROGRAMME,
    ECRAN_SANS_PROGRAMME: ECRAN_SANS_PROGRAMME,
    effacerPesee: effacerPesee,
    resumeBilan: resumeBilan,
    lireMesure: lireMesure,
    noterMesures: noterMesures,
    MESSAGES_MESURES: MESSAGES_MESURES,
    TEXTE_RAPPEL: TEXTE_RAPPEL,
    noterJour: noterJour,
    MESSAGES_SUIVI: MESSAGES_SUIVI,
    dureeFaite: dureeFaite,
    creerMaintien: creerMaintien,
    texteEcranReste: texteEcranReste,
    TEXTES_MAINTIEN: TEXTES_MAINTIEN,
    AVERTISSEMENT_ECRAN: AVERTISSEMENT_ECRAN,
    TEXTE_DOULEUR: TEXTE_DOULEUR,
    QUESTION_ARRET: QUESTION_ARRET,
    arreterSeance: arreterSeance,
    mentionsSeance: mentionsSeance,
    ZONES_DOULEUR: ZONES_DOULEUR,
    CHOIX_RESTE: CHOIX_RESTE,
    douleur: douleur,
    noterReste: noterReste,
    terminerSeance: terminerSeance,
    texteBilanSeance: texteBilanSeance,
    controlerSaisie: controlerSaisie,
    BORNES: BORNES,
    TEXTES_METHODE: TEXTES_METHODE,
    texteDescente: texteDescente,
    construireDeroule: construireDeroule,
    dureeRepos: dureeRepos,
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
