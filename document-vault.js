'use strict';

(() => {
  const MAX_FILE = 5 * 1024 * 1024;
  const MAX_FILES = 5;
  const MAX_BACKUP = 36 * 1024 * 1024;
  const ITERATIONS = 600000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const status = document.getElementById('vault-status');
  const controls = document.getElementById('vault-controls');
  const password = document.getElementById('vault-passphrase');
  const confirmPassword = document.getElementById('vault-confirm');
  const list = document.getElementById('vault-list');
  let db;
  let key = null;
  let epoch = '';
  let busy = false;
  let changedWhileBusy = false;
  let channel = null;
  if (typeof BroadcastChannel === 'function') {
    try { channel = new BroadcastChannel('next-chapter-document-vault-v1'); }
    catch (error) { console.warn('Document tab notifications unavailable; use one tab:', error); }
  }

  function randomBytes(length) {
    return crypto.getRandomValues(new Uint8Array(length));
  }

  function encode(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(binary);
  }

  function decode(value) {
    if (typeof value !== 'string' || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error('Invalid encrypted document backup.');
    const binary = atob(value);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
  }

  function id() {
    return Array.from(randomBytes(16), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function derive(passphrase, salt) {
    const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function seal(secret, bytes, context) {
    const iv = randomBytes(12);
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, secret, bytes);
    return { iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) };
  }

  async function unseal(secret, record, context) {
    try {
      return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(record.iv), additionalData: encoder.encode(context) }, secret, decode(record.ciphertext)));
    } catch (error) {
      if (error.name === 'OperationError') throw new Error('An encrypted document or backup is damaged.');
      throw error;
    }
  }

  function validConfig(config) {
    return config && config.id === 'config' && config.version === 1 && config.iterations === ITERATIONS &&
      typeof config.epoch === 'string' && /^[a-f0-9]{32}$/.test(config.epoch) &&
      decode(config.salt).length === 16 && decode(config.iv).length === 12 &&
      decode(config.ciphertext).length === encoder.encode('next-chapter-vault-v1').length + 16;
  }

  async function unlockConfig(config, passphrase) {
    if (!validConfig(config)) throw new Error('The document vault configuration is invalid.');
    const secret = await derive(passphrase, decode(config.salt));
    let check;
    try {
      check = decoder.decode(await unseal(secret, config, 'config'));
    } catch (error) {
      throw new Error('Incorrect passphrase or damaged document vault.');
    }
    if (check !== 'next-chapter-vault-v1') throw new Error('Incorrect passphrase or damaged document vault.');
    return secret;
  }

  function getRecords() {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readonly');
      const request = tx.objectStore('records').getAll();
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error || new Error('Could not read document storage.'));
      tx.onabort = () => reject(tx.error || new Error('Could not read document storage.'));
    });
  }

  function writeRecords(expected, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('records', 'readwrite');
      const store = tx.objectStore('records');
      let problem;
      const request = store.get('config');
      request.onsuccess = () => {
        const current = request.result;
        if (expected !== null && (current?.epoch || '') !== expected) {
          problem = new Error('Documents changed in another tab. Lock and unlock again.');
          tx.abort();
          return;
        }
        operation(store, tx, message => { problem = new Error(message); tx.abort(); });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(problem || tx.error || new Error('Could not save document storage.'));
      tx.onabort = () => reject(problem || tx.error || new Error('Could not save document storage.'));
    });
  }

  function lock() {
    key = null;
    epoch = '';
    password.value = '';
    confirmPassword.value = '';
    document.getElementById('vault-file').value = '';
    document.getElementById('vault-unlocked').hidden = true;
    document.getElementById('vault-lock').hidden = true;
    document.getElementById('vault-unlock').hidden = false;
    list.replaceChildren();
  }

  async function showLocked(message) {
    lock();
    const records = await getRecords();
    const exists = records.some(record => record.id === 'config');
    document.getElementById('vault-confirm-wrap').hidden = exists;
    document.getElementById('vault-unlock').textContent = exists ? 'Unlock documents' : 'Create document vault';
    status.textContent = message || (exists ? 'Documents are locked.' : 'No document vault yet. Choose and repeat a passphrase to create one.');
  }

  function announceChange() {
    if (channel) channel.postMessage('changed');
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    controls.querySelectorAll('button, input').forEach(element => { element.disabled = true; });
    status.textContent = 'Working...';
    try {
      await action();
    } catch (error) {
      console.error('Document vault operation failed:', error);
      status.textContent = error instanceof Error && error.message ? error.message : 'Document operation failed. Check your documents and try again.';
    } finally {
      controls.querySelectorAll('button, input').forEach(element => { element.disabled = false; });
      busy = false;
      if (changedWhileBusy) {
        changedWhileBusy = false;
        run(async () => showLocked('Documents changed in another tab. Unlock again to continue.'));
      }
    }
  }

  function documentParts(bytes) {
    if (bytes.length < 5) throw new Error('A saved document is damaged.');
    const length = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
    if (length < 2 || length > 4096 || 4 + length > bytes.length || bytes.length - 4 - length > MAX_FILE) throw new Error('A saved document is damaged.');
    const metadata = JSON.parse(decoder.decode(bytes.subarray(4, 4 + length)));
    if (!metadata || typeof metadata.name !== 'string' || !metadata.name || metadata.name.length > 255) throw new Error('A saved document is damaged.');
    return { name: metadata.name, content: bytes.subarray(4 + length) };
  }

  function fileProblem(file) {
    if (!file) return 'Choose a document first.';
    if (file.size > MAX_FILE || file.size === 0) return 'Choose a nonempty file no larger than 5 MB.';
    if (!/\.(pdf|png|jpe?g|docx?)$/i.test(file.name) || file.name.length > 255) return 'Choose a PDF, image, DOC, or DOCX file with a name under 256 characters.';
    return '';
  }

  function validateRecords(records) {
    if (!Array.isArray(records) || records.length < 1 || records.length > MAX_FILES + 1) throw new Error('Invalid encrypted document backup.');
    const config = records.find(record => record && record.id === 'config');
    if (!validConfig(config)) throw new Error('Invalid encrypted document backup.');
    const ids = new Set(['config']);
    const docs = records.filter(record => record !== config);
    for (const doc of docs) {
      if (!doc || typeof doc.id !== 'string' || !/^doc:[a-f0-9]{32}$/.test(doc.id) || ids.has(doc.id) ||
          typeof doc.ciphertext !== 'string' || doc.ciphertext.length > Math.ceil((MAX_FILE + 4096 + 20) / 3) * 4 ||
          decode(doc.iv).length !== 12 || decode(doc.ciphertext).length < 21) throw new Error('Invalid encrypted document backup.');
      ids.add(doc.id);
    }
    return { config, docs };
  }

  async function showDocuments(secret, currentEpoch) {
    const { config, docs } = validateRecords(await getRecords());
    if (config.epoch !== currentEpoch) throw new Error('Documents changed in another tab. Lock and unlock again.');
    const entries = [];
    for (const doc of docs) entries.push({ id: doc.id, ...documentParts(await unseal(secret, doc, doc.id)) });
    if (key !== secret || epoch !== currentEpoch) return;
    list.replaceChildren();
    if (!entries.length) {
      const text = document.createElement('p');
      text.textContent = 'No documents saved yet.';
      list.append(text);
    }
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'item-actions';
      const name = document.createElement('strong');
      name.textContent = `${entry.name} (${Math.ceil(entry.content.length / 1024)} KB)`;
      const download = document.createElement('button');
      download.type = 'button';
      download.dataset.vaultDownload = entry.id;
      download.textContent = 'Download';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.dataset.vaultDelete = entry.id;
      remove.className = 'delete';
      remove.textContent = 'Delete';
      row.append(name, download, remove);
      list.append(row);
    }
    status.textContent = `Documents unlocked. ${docs.length} of ${MAX_FILES} saved. Lock when finished.`;
  }

  function downloadFile(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  document.getElementById('vault-unlock').addEventListener('click', () => run(async () => {
    const passphrase = password.value;
    const records = await getRecords();
    let config = records.find(record => record.id === 'config');
    let secret;
    if (!config) {
      if (records.length) throw new Error('Document storage is incomplete. Restore a backup or reset the vault.');
      if (passphrase.length < 12) throw new Error('Use a passphrase of at least 12 characters.');
      if (passphrase !== confirmPassword.value) throw new Error('The passphrases do not match.');
      const salt = randomBytes(16);
      secret = await derive(passphrase, salt);
      config = { id: 'config', version: 1, epoch: id(), salt: encode(salt), iterations: ITERATIONS, ...await seal(secret, encoder.encode('next-chapter-vault-v1'), 'config') };
      await writeRecords('', store => store.add(config));
      announceChange();
    } else {
      secret = await unlockConfig(config, passphrase);
    }
    key = secret;
    epoch = config.epoch;
    password.value = '';
    confirmPassword.value = '';
    document.getElementById('vault-confirm-wrap').hidden = true;
    document.getElementById('vault-unlocked').hidden = false;
    document.getElementById('vault-lock').hidden = false;
    document.getElementById('vault-unlock').hidden = true;
    document.getElementById('vault-unlock').textContent = 'Unlock documents';
    try {
      await showDocuments(secret, config.epoch);
    } catch (error) {
      lock();
      throw error;
    }
  }));

  document.getElementById('vault-lock').addEventListener('click', () => run(async () => showLocked()));
  const dropZone = document.getElementById('vault-drop');
  const hub = document.getElementById('profile');
  const hasFiles = event => Array.from(event.dataTransfer?.types || []).includes('Files');
  hub.addEventListener('dragover', event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = key && !busy ? 'copy' : 'none';
    if (key && dropZone.contains(event.target)) dropZone.classList.add('drag-active');
  });
  dropZone.addEventListener('dragleave', event => {
    if (!event.relatedTarget || !dropZone.contains(event.relatedTarget)) dropZone.classList.remove('drag-active');
  });
  hub.addEventListener('drop', event => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dropZone.classList.remove('drag-active');
    if (!key || busy) {
      const message = busy ? 'Wait for the document operation to finish before dropping a file.' : 'Unlock your documents before dropping a file.';
      status.textContent = message;
      notify(message, true);
      return;
    }
    const input = document.getElementById('vault-file');
    input.value = '';
    const files = event.dataTransfer.files;
    const problem = files.length !== 1 ? 'Drop one document at a time.' : fileProblem(files[0]);
    if (problem) {
      status.textContent = problem;
      notify(problem, true);
      return;
    }
    try { input.files = files; }
    catch (error) {
      console.error('Unable to select dropped document:', error);
      status.textContent = 'Could not select the dropped file. Use the document chooser instead.';
      notify(status.textContent, true);
      return;
    }
    status.textContent = 'Document selected. Choose Encrypt and save document to keep it.';
    dropZone.scrollIntoView({ block: 'center' });
    document.getElementById('vault-add').focus();
  });
  document.getElementById('vault-add').addEventListener('click', () => run(async () => {
    if (!key) throw new Error('Unlock your documents first.');
    const file = document.getElementById('vault-file').files[0];
    const problem = fileProblem(file);
    if (problem) throw new Error(problem);
    const secret = key;
    const currentEpoch = epoch;
    const metadata = encoder.encode(JSON.stringify({ name: file.name }));
    const content = new Uint8Array(await file.arrayBuffer());
    const payload = new Uint8Array(4 + metadata.length + content.length);
    new DataView(payload.buffer).setUint32(0, metadata.length);
    payload.set(metadata, 4);
    payload.set(content, 4 + metadata.length);
    const docId = `doc:${id()}`;
    const record = { id: docId, ...await seal(secret, payload, docId) };
    if (key !== secret || epoch !== currentEpoch) throw new Error('Documents were locked before saving. Unlock and try again.');
    await writeRecords(currentEpoch, (store, tx, fail) => {
      const count = store.count();
      count.onsuccess = () => {
        if (count.result >= MAX_FILES + 1) fail('The vault holds up to 5 documents. Delete one before adding another.');
        else store.add(record);
      };
    });
    document.getElementById('vault-file').value = '';
    announceChange();
    await showDocuments(secret, currentEpoch);
    status.textContent += ' Document saved.';
  }));

  list.addEventListener('click', event => {
    const download = event.target.closest('[data-vault-download]');
    const remove = event.target.closest('[data-vault-delete]');
    if (!download && !remove) return;
    run(async () => {
      if (!key) throw new Error('Unlock your documents first.');
      const secret = key;
      const currentEpoch = epoch;
      const docId = (download || remove).dataset[download ? 'vaultDownload' : 'vaultDelete'];
      const { config, docs } = validateRecords(await getRecords());
      if (config.epoch !== currentEpoch) throw new Error('Documents changed in another tab. Lock and unlock again.');
      const record = docs.find(doc => doc.id === docId);
      if (!record) throw new Error('This document is no longer saved. Lock and unlock to refresh the list.');
      if (download) {
        const file = documentParts(await unseal(secret, record, docId));
        if (key !== secret || epoch !== currentEpoch) throw new Error('Documents were locked. Unlock and try again.');
        downloadFile(new Blob([file.content], { type: 'application/octet-stream' }), file.name);
        status.textContent = 'Download started. The downloaded copy is not encrypted.';
      } else {
        if (!confirm('Delete this document from this browser? Backups and downloaded copies are not removed.')) { await showDocuments(secret, currentEpoch); return; }
        await writeRecords(currentEpoch, store => store.delete(docId));
        announceChange();
        await showDocuments(secret, currentEpoch);
        status.textContent += ' Document deleted.';
      }
    });
  });

  document.getElementById('vault-export').addEventListener('click', () => run(async () => {
    if (!key) throw new Error('Unlock your documents before downloading the backup.');
    const secret = key;
    const currentEpoch = epoch;
    const records = await getRecords();
    if (!records.some(record => record.id === 'config')) throw new Error('Create a document vault before downloading its backup.');
    const { config, docs } = validateRecords(records);
    if (config.epoch !== currentEpoch) throw new Error('Documents changed in another tab. Lock and unlock again.');
    const manifest = await seal(secret, encoder.encode(JSON.stringify(docs.map(doc => doc.id).sort())), 'backup-manifest');
    if (key !== secret || epoch !== currentEpoch) throw new Error('Documents were locked. Unlock and try again.');
    const blob = new Blob([JSON.stringify({ format: 'next-chapter-document-vault', version: 1, records, manifest })], { type: 'application/json' });
    if (blob.size > MAX_BACKUP) throw new Error('The document backup is too large to restore.');
    downloadFile(blob, `next-chapter-documents-${localDate()}.json`);
    status.textContent = 'Encrypted document backup downloaded. Keep it and the passphrase safe.';
  }));

  document.getElementById('vault-import').addEventListener('change', event => {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    run(async () => {
      try {
        if (file.size > MAX_BACKUP) throw new Error('The document backup exceeds the 36 MB limit.');
        let backup;
        try { backup = JSON.parse(await file.text()); } catch (error) { throw new Error('The selected document backup is not valid JSON.'); }
        if (!backup || backup.format !== 'next-chapter-document-vault' || backup.version !== 1) throw new Error('This is not a supported document backup.');
        const { config, docs } = validateRecords(backup.records);
        const secret = await unlockConfig(config, password.value);
        if (!backup.manifest || decode(backup.manifest.iv).length !== 12 || decode(backup.manifest.ciphertext).length > 512) throw new Error('Invalid encrypted document backup.');
        let manifest;
        try { manifest = JSON.parse(decoder.decode(await unseal(secret, backup.manifest, 'backup-manifest'))); }
        catch (error) { throw new Error('The encrypted document backup is damaged.'); }
        const ids = docs.map(doc => doc.id).sort();
        if (!Array.isArray(manifest) || manifest.length !== ids.length || manifest.some((value, index) => value !== ids[index])) throw new Error('The encrypted document backup is incomplete or damaged.');
        for (const doc of docs) documentParts(await unseal(secret, doc, doc.id));
        if (!confirm('Replace all documents in this browser with this encrypted backup? Planning data and other devices will not change.')) { status.textContent = 'Document restore cancelled.'; return; }
        const replacement = { id: 'config', version: 1, epoch: id(), salt: config.salt, iterations: ITERATIONS, iv: config.iv, ciphertext: config.ciphertext };
        await writeRecords(null, store => {
          store.clear();
          store.add(replacement);
          for (const doc of docs) store.add({ id: doc.id, iv: doc.iv, ciphertext: doc.ciphertext });
        });
        announceChange();
        await showLocked('Document backup restored. Unlock with its passphrase.');
      } finally {
        input.value = '';
      }
    });
  });

  document.getElementById('vault-clear').addEventListener('click', () => run(async () => {
    if (!confirm('Delete all saved documents and reset this vault? This cannot be undone. Backups and downloaded copies are not removed.')) { status.textContent = 'Document deletion cancelled.'; return; }
    await writeRecords(null, store => store.clear());
    announceChange();
    await showLocked('Documents deleted from this browser. Backups and downloaded copies were not removed.');
  }));

  document.querySelectorAll('[data-vault-link]').forEach(link => link.addEventListener('click', () => {
    requestAnimationFrame(() => { showPage(); document.getElementById('document-vault-title').scrollIntoView({ block: 'center' }); document.getElementById('document-vault-title').focus(); });
  }));

  if (channel) channel.addEventListener('message', () => {
    if (busy) changedWhileBusy = true;
    else run(async () => showLocked('Documents changed in another tab. Unlock again to continue.'));
  });
  if (!window.isSecureContext || !window.crypto?.subtle || !window.indexedDB) {
    status.textContent = 'Document storage is unavailable in this browser or connection. Use a secure context and keep original files separately.';
    return;
  }
  const request = indexedDB.open('next-chapter-document-vault-v1', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('records', { keyPath: 'id' });
  request.onblocked = () => { status.textContent = 'Document storage is blocked by another tab. Close other tabs and reload.'; };
  request.onerror = () => { status.textContent = 'Document storage could not be opened. Check browser storage settings and keep your originals.'; };
  request.onsuccess = () => {
    db = request.result;
    db.onversionchange = () => { db.close(); lock(); controls.hidden = true; status.textContent = 'Document storage changed in another tab. Reload to continue.'; };
    controls.hidden = false;
    run(async () => showLocked());
  };
})();
