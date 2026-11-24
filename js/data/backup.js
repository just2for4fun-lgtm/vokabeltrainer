/* Sicherung: Fortschritt, Einstellungen und eigene Decks als eine JSON-Datei.
   Gedacht für Gerätewechsel oder als Absicherung – kein Cloud-Sync. */

export const BACKUP_FORMAT = 'vokabeltrainer-backup';
export const BACKUP_VERSION = 1;

export function createBackup({ progress, settings, userDecks }){
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    progress, settings, userDecks
  };
}

export function parseBackup(text){
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('Die Datei ist keine gültige Sicherung (kein JSON).'); }
  if (!data || data.format !== BACKUP_FORMAT) throw new Error('Die Datei ist keine Vokabeltrainer-Sicherung.');
  if (typeof data.progress !== 'object' || typeof data.settings !== 'object' || !Array.isArray(data.userDecks)){
    throw new Error('Die Sicherung ist unvollständig.');
  }
  return data;
}

export function backupFileName(){
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return 'vokabeltrainer-sicherung-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json';
}
