/* Sicherung: Fortschritt, Einstellungen, Antwort-Historie und eigene Decks als
   eine JSON-Datei. Gedacht für Gerätewechsel oder als Absicherung – kein Cloud-Sync.
   Version 2 (ab App 2.1.0) enthält zusätzlich "history"; Sicherungen der
   Version 1 (ohne Historie) lassen sich weiterhin laden. */

export const BACKUP_FORMAT = 'vokabeltrainer-backup';
export const BACKUP_VERSION = 2;

export function createBackup({ progress, settings, userDecks, history = {} }){
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    progress, settings, userDecks, history
  };
}

export function parseBackup(text){
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('Die Datei ist keine gültige Sicherung (kein JSON).'); }
  if (!data || data.format !== BACKUP_FORMAT) throw new Error('Die Datei ist keine Vokabeltrainer-Sicherung.');
  if (typeof data.progress !== 'object' || typeof data.settings !== 'object' || !Array.isArray(data.userDecks)){
    throw new Error('Die Sicherung ist unvollständig.');
  }
  if (data.progress === null || data.settings === null) throw new Error('Die Sicherung ist unvollständig.');
  if (!data.history || typeof data.history !== 'object') data.history = {};   // Version 1
  return data;
}

export function backupFileName(){
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return 'vokabeltrainer-sicherung-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json';
}
