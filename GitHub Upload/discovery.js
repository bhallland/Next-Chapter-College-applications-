'use strict';

const DIRECTORY_URL = 'https://scholarships.grudged.io/scholarships.json';
const US_REGIONS = new Set('AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC AS GU MP PR VI'.split(' '));
let directory = null;
let directoryLoading = null;
let directoryLoadedAt = null;

function safeDirectoryURL(value) {
  const url = safeURL(value);
  return url.startsWith('https://') ? url : '';
}

function strings(value) {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : [];
}

function directoryMatchesResidency(item, residence) {
  const listed = strings(item.eligibility?.residency).map(value => value.toUpperCase());
  return !listed.length || listed.includes('US') || listed.includes(residence) ||
    listed.some(value => value !== 'US' && !US_REGIONS.has(value));
}

function directoryMatchesWindow(item, filter) {
  const availability = directoryAvailability(item);
  return filter === 'all' || ['open', 'rolling'].includes(availability) ||
    (filter === 'open-unknown' && availability === 'unknown');
}

function directoryVerification(item) {
  const date = item.provenance?.last_verified;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: 'unknown', date: '' };
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return { status: 'unknown', date: '' };
  const today = new Date(`${localDate()}T00:00:00Z`);
  const ageDays = (today - parsed) / 86400000;
  if (ageDays < 0) return { status: 'unknown', date: '' };
  return { status: ageDays <= 365 ? 'recent' : 'older', date };
}

function directoryLoadNote() {
  return directoryLoadedAt ? `Directory downloaded ${directoryLoadedAt.toLocaleString()}; this does not verify its listings.` : '';
}

function directoryMatchesQuery(item, query) {
  return [item.name, item.sponsor, item.summary].filter(value => typeof value === 'string').join(' ').toLowerCase().includes(query);
}

function directoryAvailability(item) {
  const today = localDate();
  const deadline = item.deadline || {};
  const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (isDate(deadline.date) && deadline.date < today) return 'closed';
  if (isDate(deadline.opens) && deadline.opens > today) return 'upcoming';
  return ['open', 'rolling', 'closed', 'upcoming'].includes(item.availability) ? item.availability : 'unknown';
}

function directoryFit(item) {
  const eligibility = item.eligibility || {};
  const notes = [];
  let matches = 0;
  const levels = strings(eligibility.education_level);
  const pathway = data.profile.pathway;
  const broadLevel = pathway === 'Graduate' ? 'graduate' :
    ['First-year undergraduate', 'Transfer undergraduate'].includes(pathway) ? 'undergraduate' : '';
  if (!broadLevel || !levels.length) {
    notes.push('Education level: not enough information to compare.');
  } else if (levels.includes(broadLevel)) {
    notes.push(`Education level: your ${broadLevel} pathway appears in the directory's list.`);
    matches++;
  } else {
    notes.push('Education level: your broad pathway is not listed; review the provider’s exact requirements.');
  }
  const states = strings(eligibility.residency).map(value => value.toUpperCase());
  const residence = (data.profile.scholarshipResidency || '').trim().toUpperCase();
  if (!states.length || !US_REGIONS.has(residence)) {
    notes.push('Residency: no comparable residency information; verify requirements.');
  } else if (states.includes(residence)) {
    notes.push('Residency: your entered state appears in the directory’s list; verify its rules.');
    matches++;
  } else {
    notes.push('Residency: review the provider’s residency requirements.');
  }
  const areas = strings(eligibility.fields_of_study);
  const area = (data.profile.studyArea || '').trim().toLowerCase();
  if (!areas.length || !area) {
    notes.push('Field of study: no comparable information; verify requirements.');
  } else if (areas.some(value => value.trim().toLowerCase() === area)) {
    notes.push('Field of study: the entered wording matches a listed field.');
    matches++;
  } else {
    notes.push('Field of study: wording differs; check related fields with the provider.');
  }
  return { matches, notes };
}

function directoryCard(item, fit) {
  const availability = directoryAvailability(item);
  const labels = { open: 'Reported open', rolling: 'Reported rolling', closed: 'Reported closed / past date', upcoming: 'Reported upcoming', unknown: 'Window unconfirmed' };
  const deadline = item.deadline || {};
  const eligibility = item.eligibility || {};
  const award = item.award || {};
  const links = item.links || {};
  const provenance = item.provenance || {};
  const verification = directoryVerification(item);
  const verificationLabel = verification.status === 'recent' ? 'Directory verification within 365 days' :
    verification.status === 'older' ? 'Directory verification over 365 days old' : 'Verification date unknown';
  const applyUrl = safeDirectoryURL(links.apply_url);
  const infoUrl = safeDirectoryURL(links.info_url) || safeDirectoryURL(provenance.source_url);
  const sourceUrl = safeDirectoryURL(provenance.source_url);
  const saved = data.scholarship.some(entry => entry.directoryId === item.id);
  const amount = typeof award.amount_max === 'number' && Number.isFinite(award.amount_max) ?
    `Up to ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(award.amount_max)}` : 'Amount varies or unknown';
  const details = [
    ...strings(eligibility.other),
    ...strings(eligibility.education_level).map(value => `Education level: ${value}`),
    ...strings(eligibility.residency).map(value => `Residency listed: ${value}`),
    ...strings(eligibility.fields_of_study).map(value => `Field listed: ${value}`),
    ...(typeof eligibility.gpa_min === 'number' ? [`Listed minimum GPA: ${eligibility.gpa_min}; verify scale and conditions.`] : []),
    ...strings(eligibility.citizenship).map(value => `Citizenship listed: ${value}`),
    ...strings(item.review_flags).map(value => `Directory review flag: ${value}`),
    ...(deadline.notes ? [`Deadline notes: ${deadline.notes}`] : [])
  ];
  return `<article class="item-card discovery-card">
    <div class="eyebrow muted">${escapeHTML(item.sponsor || 'PROVIDER NOT LISTED')}</div><h3>${escapeHTML(item.name)}</h3>
    <div class="meta">${badge(labels[availability])}${badge(amount)}${badge(verificationLabel)}</div>
    <p>${escapeHTML(item.summary || 'See the provider for details.')}</p>
    <p><strong>Listed deadline:</strong> ${escapeHTML(deadline.date ? displayDate(deadline.date) : 'Not confirmed')}<br>
    <strong>Directory-reported source verification:</strong> ${escapeHTML(verification.date ? displayDate(verification.date) : 'Unknown')}</p>
    <div class="fit-notes"><strong>Profile comparison · ${fit.matches} matching ${fit.matches === 1 ? 'signal' : 'signals'}</strong><ul>${fit.notes.map(note => `<li>${escapeHTML(note)}</li>`).join('')}</ul></div>
    <details><summary>Listed requirements and review notes</summary>${details.length ? `<ul>${details.map(detail => `<li>${escapeHTML(detail)}</li>`).join('')}</ul>` : '<p>No details listed. Verify with the provider.</p>'}</details>
    ${applyUrl ? `<a class="button primary apply-link" href="${escapeHTML(applyUrl)}" target="_blank" rel="noopener noreferrer">Open application link ↗</a>` : infoUrl ? `<a class="button primary apply-link" href="${escapeHTML(infoUrl)}" target="_blank" rel="noopener noreferrer">Find how to apply ↗</a>` : '<p>No HTTPS application or information link is available in this listing.</p>'}
    <div class="item-actions">${sourceUrl ? `<a href="${escapeHTML(sourceUrl)}" target="_blank" rel="noopener noreferrer">Verify source ↗</a>` : ''}<button type="button" data-save-directory="${escapeHTML(item.id)}" ${saved ? 'disabled' : ''}>${saved ? 'Saved' : 'Save scholarship'}</button></div>
  </article>`;
}

function renderDirectory() {
  if (!directory) return;
  const query = document.getElementById('discovery-query').value.trim().toLowerCase();
  const windowFilter = document.getElementById('discovery-window').value;
  const residencyFilter = document.getElementById('discovery-residency').value;
  const freshnessFilter = document.getElementById('discovery-freshness').value;
  const residence = (data.profile.scholarshipResidency || '').trim().toUpperCase();
  if (residencyFilter === 'profile' && !US_REGIONS.has(residence)) {
    document.getElementById('discovery-status').textContent = 'Add a valid scholarship residency state in your profile to use this filter.';
    document.getElementById('discovery-list').innerHTML = '';
    return;
  }
  const candidates = directory.map(item => ({ item, fit: directoryFit(item) })).filter(({ item }) => {
    return directoryMatchesWindow(item, windowFilter) &&
      (residencyFilter === 'all' || directoryMatchesResidency(item, residence)) &&
      (freshnessFilter === 'all' || directoryVerification(item).status === 'recent') &&
      directoryMatchesQuery(item, query);
  }).sort((a, b) => b.fit.matches - a.fit.matches || a.item.name.localeCompare(b.item.name));
  document.getElementById('discovery-status').textContent =
    `${candidates.length} results from ${directory.length} directory entries. ${residencyFilter === 'profile' ? 'Includes national and unconfirmed residency listings; school location is not filtered. ' : ''}${freshnessFilter === 'recent' ? 'Older or unknown verification dates are excluded. ' : ''}Ordered by matching signals, not eligibility. ${directoryLoadNote()} Verify availability and details with the provider.`;
  document.getElementById('discovery-list').innerHTML = candidates.length ?
    candidates.map(({ item, fit }) => directoryCard(item, fit)).join('') :
    empty('✧', 'No results in this view.', 'Try another keyword or adjust the optional filters.');
}

function loadDirectory() {
  if (directoryLoading) return directoryLoading;
  directoryLoading = (async () => {
  const button = document.getElementById('search-directory');
  button.disabled = true;
  document.getElementById('discovery-status').textContent = 'Loading directory...';
  try {
    const response = await fetch(DIRECTORY_URL, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`Directory returned HTTP ${response.status}`);
    const payload = await response.json();
    if (!Array.isArray(payload.results) || payload.results.some(item => !item || typeof item.id !== 'string' || typeof item.name !== 'string')) {
      throw new Error('Unrecognized directory data');
    }
    directory = payload.results;
    directoryLoadedAt = new Date();
    button.textContent = 'Refresh directory ↗';
    renderDirectory();
  } catch (error) {
    console.error('Unable to load scholarship directory:', error);
    directory = null;
    directoryLoadedAt = null;
    document.getElementById('discovery-list').innerHTML = '';
    document.getElementById('discovery-status').textContent = 'Could not load the directory. Check your connection and try again, or use the other search resources below.';
  } finally {
    button.disabled = false;
    window.dispatchEvent(new Event('next-chapter-directory-change'));
  }
  })().finally(() => { directoryLoading = null; });
  return directoryLoading;
}

async function saveDirectoryEntry(id) {
  const item = directory?.find(entry => entry.id === id);
  if (!item) { notify('This scholarship could not be found. Search again.', true); return; }
  if (data.scholarship.some(entry => entry.directoryId === id)) { notify('This scholarship is already saved.'); return; }
  const eligibility = item.eligibility || {};
  const provenance = item.provenance || {};
  const notes = [
    item.summary,
    ...strings(eligibility.other),
    ...strings(item.review_flags).map(flag => `Review: ${flag}`),
    `Directory snapshot; verify requirements and deadlines. Last verified: ${provenance.last_verified || 'unknown'}.`,
    safeDirectoryURL(provenance.source_url) ? `Source: ${safeDirectoryURL(provenance.source_url)}` : ''
  ].filter(Boolean).join('\n');
  const deadline = item.deadline?.date;
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    directoryId: item.id, name: item.name, provider: item.sponsor || '',
    status: 'Researching', amount: item.award?.amount_max != null ? `Up to $${item.award.amount_max}` : '',
    deadline: typeof deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : '',
    url: safeDirectoryURL(item.links?.info_url) || safeDirectoryURL(provenance.source_url) || safeDirectoryURL(item.links?.apply_url),
    applicationUrl: safeDirectoryURL(item.links?.apply_url),
    pathways: [], studyArea: '', notes
  };
  if (await saveData({ ...data, scholarship: [...data.scholarship, entry] })) {
    render();
    renderDirectory();
    notify('Scholarship saved. Verify details with the provider.');
  }
}

document.getElementById('search-directory').addEventListener('click', loadDirectory);
document.getElementById('discovery-query').addEventListener('input', renderDirectory);
document.getElementById('discovery-window').addEventListener('change', renderDirectory);
document.getElementById('discovery-residency').addEventListener('change', renderDirectory);
document.getElementById('discovery-freshness').addEventListener('change', renderDirectory);
document.getElementById('profile-form').addEventListener('submit', renderDirectory);
window.addEventListener('next-chapter-profile-change', renderDirectory);
document.addEventListener('click', event => {
  const save = event.target.closest('[data-save-directory]');
  if (save) saveDirectoryEntry(save.dataset.saveDirectory);
  if (event.target.closest('[data-delete="scholarship"]')) renderDirectory();
});
