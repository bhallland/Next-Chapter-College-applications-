'use strict';

const planningCrypto = (() => {
  const iterations = 600000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const context = encoder.encode('next-chapter-planning-v2');

  function encode(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(binary);
  }

  function decode(value) {
    if (typeof value !== 'string' || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
      throw new Error('Invalid encrypted planning data.');
    }
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  }

  async function derive(passphrase, salt) {
    const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function encrypt(key, salt, contents) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context }, key, encoder.encode(JSON.stringify(contents)));
    return { format: 'next-chapter-encrypted-planning', version: 2, iterations, salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) };
  }

  async function create(passphrase, contents) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await derive(passphrase, salt);
    return { key, salt, record: await encrypt(key, salt, contents) };
  }

  async function open(record, passphrase) {
    if (!record || record.format !== 'next-chapter-encrypted-planning' || record.version !== 2 || record.iterations !== iterations) {
      throw new Error('Unsupported encrypted planning data.');
    }
    const salt = decode(record.salt);
    const iv = decode(record.iv);
    const ciphertext = decode(record.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) throw new Error('Invalid encrypted planning data.');
    const key = await derive(passphrase, salt);
    let plaintext;
    try {
      plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: context }, key, ciphertext);
    } catch (error) {
      if (error.name === 'OperationError') throw new Error('Incorrect passphrase or damaged encrypted planning data.');
      throw error;
    }
    return { key, salt, contents: JSON.parse(decoder.decode(plaintext)) };
  }

  return { create, encrypt, open };
})();
