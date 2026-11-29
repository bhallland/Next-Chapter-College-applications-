'use strict';

const BACKUP_FORMAT = 'next-chapter-backup';
const BACKUP_VERSION = 2;
const MAX_BACKUP_SIZE = 5 * 1024 * 1024;
const backupStatus = document.getElementById('backup-status');

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateBackup(backup) {
  if (!isRecord(backup) || backup.format !== BACKUP_FORMAT || backup.version !== 1 || !isRecord(backup.data)) {
    throw new Error('This is not a supported Next Chapter backup.');
  }
  const contents = backup.data;
  const collections = ['college', 'scholarship', 'task', 'essay', 'activity'];
  const allowed = new Set([...collections, 'profile', 'onboardingComplete', 'guideGoal', 'guideCollegeId', 'preparingScholarshipId', 'planningFocus']);
  if (Object.keys(contents).some(key => !allowed.has(key)) ||
      !isRecord(contents.profile) ||
      Object.values(contents.profile).some(value => typeof value !== 'string') ||
      (contents.guideGoal !== undefined && !['program', 'school', 'aid', 'plan'].includes(contents.guideGoal)) ||
      (contents.guideCollegeId !== undefined && typeof contents.guideCollegeId !== 'string') ||
      (contents.preparingScholarshipId !== undefined && typeof contents.preparingScholarshipId !== 'string') ||
      (contents.planningFocus !== undefined && !['', 'college', 'scholarships', 'both'].includes(contents.planningFocus)) ||
      (contents.onboardingComplete !== undefined && typeof contents.onboardingComplete !== 'boolean')) {
    throw new Error('The backup contains unsupported profile or data fields.');
  }
  for (const type of collections) {
    if (!Array.isArray(contents[type])) throw new Error(`The backup is missing its ${type} list.`);
    const ids = new Set();
    for (const item of contents[type]) {
      if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim() ||
          typeof item.name !== 'string' || !item.name.trim() || ids.has(item.id)) {
        throw new Error(`The backup contains an invalid ${type} entry.`);
      }
      ids.add(item.id);
      for (const [key, value] of Object.entries(item)) {
        if (key === 'pathways') {
          if (!Array.isArray(value) || value.some(entry => typeof entry !== 'string')) throw new Error('The backup contains invalid pathways.');
        } else if (key === 'done') {
          if (typeof value !== 'boolean') throw new Error('The backup contains an invalid task status.');
        } else if (typeof value !== 'string') {
          throw new Error(`The backup contains an unsupported ${type} field.`);
        }
      }
    }
  }
  return contents;
}

document.getElementById('export-backup').addEventListener('click', () => {
  if (!planningKey || savingPlanning) {
    backupStatus.textContent = 'Unlock planning data and wait for any save to finish before exporting.';
    return;
  }
  if (document.body.classList.contains('storage-unavailable')) {
    backupStatus.textContent = 'Cannot export because saved data could not be read.';
    return;
  }
  if (document.body.classList.contains('storage-conflict')) {
    backupStatus.textContent = 'Cannot export this older view. Copy unsaved writing somewhere private, then reload to export the latest saved work.';
    return;
  }
  try {
    if (localStorage.getItem(STORAGE_KEY) !== savedSnapshot) {
      reportStorageConflict();
      backupStatus.textContent = 'Cannot export this older view. Copy unsaved writing somewhere private, then reload to export the latest saved work.';
      return;
    }
    const backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), encrypted: JSON.parse(savedSnapshot) };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    if (blob.size > MAX_BACKUP_SIZE) {
      backupStatus.textContent = 'This backup exceeds the 5 MB restore limit and cannot be downloaded.';
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `next-chapter-backup-${localDate()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    backupStatus.textContent = 'Encrypted backup download started. Keep it and your planning passphrase safe.';
  } catch (error) {
    console.error('Unable to export backup:', error);
    backupStatus.textContent = 'Could not create the backup. Check your browser settings and try again.';
  }
});

document.getElementById('import-backup').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > MAX_BACKUP_SIZE) throw new Error('The backup exceeds the 5 MB limit.');
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch (error) {
      throw new Error('The selected file is not valid JSON.');
    }
    let contents;
    if (isRecord(parsed) && parsed.format === BACKUP_FORMAT && parsed.version === BACKUP_VERSION) {
      const passphrase = document.getElementById('backup-passphrase').value;
      if (!passphrase) throw new Error('Enter the planning passphrase used for this backup.');
      const opened = await planningCrypto.open(parsed.encrypted, passphrase);
      contents = validateBackup({ format: BACKUP_FORMAT, version: 1, data: opened.contents });
    } else {
      contents = validateBackup(parsed);
    }
    if (!confirm('Restore this backup? It will replace all current profile details, lists, tasks, activities, and drafts in this browser.')) {
      backupStatus.textContent = 'Restore cancelled; current data was not changed.';
      return;
    }
    if (!await saveData(contents)) {
      backupStatus.textContent = 'Could not restore the backup. Current data was not changed.';
      return;
    }
    populateProfileForm();
    prepareWelcome();
    document.getElementById('welcome-setup').hidden = true;
    render();
    window.dispatchEvent(new Event('next-chapter-profile-change'));
    backupStatus.textContent = 'Backup restored in this browser.';
  } catch (error) {
    console.error('Unable to restore backup:', error);
    backupStatus.textContent = `Could not restore: ${error.message}`;
  } finally {
    input.value = '';
    document.getElementById('backup-passphrase').value = '';
  }
});
