/**
 * Prospection Lesquin -> Google Sheets
 * À coller dans : Google Sheets > Extensions > Apps Script (remplacer tout le contenu).
 * Puis : Déployer > Nouveau déploiement > Application Web
 *        Exécuter en tant que : Moi  |  Qui a accès : Tout le monde
 * Copiez le lien qui se termine par /exec dans l'application (Mes données > Google Sheets).
 */
const NOM_ONGLET = 'Prospects';
const ENTETES = ['ID', 'Créé le', 'Rue', 'Secteur', 'Numéro', 'Nom', 'Prénom', 'Téléphone', 'Mail', 'Description', 'Statut de l\'adresse', 'Envoyé le', 'Catégorie'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const data = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(NOM_ONGLET) || ss.insertSheet(NOM_ONGLET);
    if (sh.getLastRow() === 0) {
      sh.appendRow(ENTETES);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, ENTETES.length).setFontWeight('bold');
    }
    const last = sh.getLastRow();
    const connus = new Set(last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : []);
    const envoye = Utilities.formatDate(new Date(), 'Europe/Paris', 'dd/MM/yyyy HH:mm');
    const lignes = (data.rows || []).filter(function (r) { return r.id && !connus.has(String(r.id)); }).map(function (r) {
      return [r.id, r.cree_le, r.rue, r.secteur, r.numero, r.nom, r.prenom, r.telephone, r.mail, r.description, r.statut, envoye, r.categorie].map(function (v) { return v == null ? '' : String(v); });
    });
    if (lignes.length) {
      const plage = sh.getRange(sh.getLastRow() + 1, 1, lignes.length, ENTETES.length);
      plage.setNumberFormat('@');
      plage.setValues(lignes);
    }
    return json({ ok: true, added: lignes.length, skipped: (data.rows || []).length - lignes.length });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json({ ok: true, app: 'prospection-lesquin' });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
