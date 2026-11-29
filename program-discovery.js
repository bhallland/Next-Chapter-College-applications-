'use strict';

const programStatus = document.getElementById('program-status');
const programResultsElement = document.getElementById('program-results');
const programChoice = document.getElementById('program-choice');
const programOptions = document.getElementById('program-options');
const programPrevious = document.getElementById('program-prev');
const programNext = document.getElementById('program-next');
const programPageSize = 20;
let programMatches = [];
let programPage = 0;
let programOrigin = null;
let programDataPromise = null;

function loadProgramData() {
  if (!programDataPromise) {
    programDataPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'program-data.js';
      script.onload = () => {
        const catalog = window.nextChapterProgramData;
        if (!catalog || !catalog.programs || !catalog.schools || !catalog.zctas) {
          reject(new Error('The program data file is invalid.'));
        } else {
          resolve(catalog);
        }
      };
      script.onerror = () => reject(new Error('The program data file could not be loaded. Check that all app files are available and try again.'));
      document.head.append(script);
    }).catch(error => {
      programDataPromise = null;
      throw error;
    });
  }
  return programDataPromise;
}

function programDistance(origin, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const radians = Math.PI / 180;
  const deltaLat = (lat - origin[0]) * radians;
  const deltaLon = (lon - origin[1]) * radians;
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(origin[0] * radians) *
    Math.cos(lat * radians) * Math.sin(deltaLon / 2) ** 2;
  return 3958.7613 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function renderProgramResults() {
  const code = programChoice.value;
  const catalog = window.nextChapterProgramData;
  if (!code || !programOrigin || !catalog?.programs[code]) {
    programMatches = [];
    programResultsElement.innerHTML = '';
    programPrevious.disabled = true;
    programNext.disabled = true;
    return;
  }
  const distanceLimit = Number(document.getElementById('program-distance').value) || Infinity;
  const control = document.getElementById('program-control').value;
  const costLimit = Number(document.getElementById('program-cost').value) || Infinity;
  const sort = document.getElementById('program-sort').value;
  let excludedDistance = 0;
  let excludedCost = 0;
  const matches = [];
  for (const id of catalog.programs[code][1]) {
    const school = catalog.schools[id];
    if (!school || (control && school[7] !== control)) continue;
    const miles = programDistance(programOrigin, school[3], school[4]);
    if (distanceLimit !== Infinity && miles === null) { excludedDistance++; continue; }
    if (miles !== null && miles > distanceLimit) continue;
    if (costLimit !== Infinity && school[8] === null) { excludedCost++; continue; }
    if (school[8] !== null && school[8] > costLimit) continue;
    matches.push({ id, school, miles });
  }
  const value = result => sort === 'cost' ? result.school[8] : result.miles;
  matches.sort((a, b) => {
    const av = value(a), bv = value(b);
    return (av === null ? Infinity : av) - (bv === null ? Infinity : bv) ||
      a.school[0].localeCompare(b.school[0]) || a.id.localeCompare(b.id);
  });
  programMatches = matches;
  programPage = Math.min(programPage, Math.max(0, Math.ceil(matches.length / programPageSize) - 1));
  const first = programPage * programPageSize;
  const page = matches.slice(first, first + programPageSize);
  programPrevious.disabled = programPage === 0;
  programNext.disabled = first + page.length >= matches.length;
  const exclusions = [
    excludedDistance ? `${excludedDistance} without a location excluded by distance` : '',
    excludedCost ? `${excludedCost} without a comparable price excluded by price` : ''
  ].filter(Boolean);
  programStatus.textContent = matches.length ?
    `Showing ${first + 1}–${first + page.length} of ${matches.length} reported schools.${exclusions.length ? ` ${exclusions.join('; ')}.` : ''}` :
    `No reported schools match these filters.${exclusions.length ? ` ${exclusions.join('; ')}.` : ''} Try broader filters or another program.`;
  programResultsElement.innerHTML = page.map(({ id, school, miles }) => {
    const [name, city, state, , , web, application, , price] = school;
    const saved = data.college.some(entry => entry.scorecardId === id);
    const website = collegeWebsite(web);
    const apply = collegeWebsite(application);
    const location = [city, state].filter(Boolean).join(', ');
    const roundedMiles = Math.round(miles);
    const distance = miles === null ? 'Distance unavailable' : `About ${roundedMiles} ${roundedMiles === 1 ? 'mile' : 'miles'} away`;
    const priceText = price === null ? 'Comparable net price unavailable' :
      `2022–23 average net price: ${price < 0 ? '-' : ''}$${Math.abs(price).toLocaleString()} per year`;
    return `<article class="item-card"><div class="eyebrow muted">${escapeHTML(location || 'LOCATION NOT LISTED')} · ${escapeHTML(distance)}</div>
      <h3>${escapeHTML(name)}</h3><p>${escapeHTML(priceText)}. This is not your cost; verify current program details.</p>
      ${website ? `<a class="small-link" href="${escapeHTML(website)}" target="_blank" rel="noopener noreferrer">Visit school ↗</a>` : ''}
      ${apply ? `<p><a class="small-link" href="${escapeHTML(apply)}" target="_blank" rel="noopener noreferrer">School application page ↗</a></p>` : ''}
      <div class="item-actions"><button type="button" data-save-program-school="${escapeHTML(id)}" ${saved ? 'disabled' : ''}>${saved ? 'Saved' : 'Save college'}</button></div></article>`;
  }).join('');
}

document.getElementById('program-search-form').addEventListener('submit', async event => {
  event.preventDefault();
  const query = document.getElementById('program-query').value.trim().toLowerCase();
  const zip = document.getElementById('program-zip').value.trim();
  if (!query || !/^\d{5}$/.test(zip)) {
    programStatus.textContent = 'Enter a program and a five-digit ZIP code.';
    return;
  }
  const button = document.getElementById('program-search-button');
  const fields = [document.getElementById('program-query'), document.getElementById('program-zip')];
  button.disabled = true;
  fields.forEach(field => { field.disabled = true; });
  programOptions.hidden = true;
  programResultsElement.innerHTML = '';
  programPrevious.disabled = true;
  programNext.disabled = true;
  programStatus.textContent = 'Loading program data...';
  try {
    const catalog = await loadProgramData();
    const origin = catalog.zctas[zip];
    if (!origin) throw new Error('No Census ZIP area matches this ZIP code. Try a nearby ZIP or search colleges below.');
    programOrigin = origin;
    const terms = query.split(/\s+/);
    const entries = Object.entries(catalog.programs).filter(([code, [title]]) =>
      (query === 'hvac' && ['15.0501', '47.0201'].includes(code)) ||
      terms.every(term => `${title} ${code}`.toLowerCase().includes(term))
    ).sort((a, b) => a[1][0].localeCompare(b[1][0]));
    if (!entries.length) {
      programStatus.textContent = 'No reported program title matches. Try a related field or a different term; job titles such as landman may not have their own category.';
      return;
    }
    programChoice.innerHTML = '<option value="">Choose a program</option>' + entries.map(([code, [title]]) =>
      `<option value="${escapeHTML(code)}">${escapeHTML(title)} (${escapeHTML(code)})</option>`).join('');
    programOptions.hidden = false;
    if (entries.length === 1) {
      programChoice.value = entries[0][0];
      programPage = 0;
      renderProgramResults();
    } else {
      programStatus.textContent = `Found ${entries.length} program titles. Choose one to see schools.`;
    }
  } catch (error) {
    console.error('Unable to find programs:', error);
    programStatus.textContent = error.message;
  } finally {
    button.disabled = false;
    fields.forEach(field => { field.disabled = false; });
  }
});

for (const id of ['program-choice', 'program-distance', 'program-control', 'program-cost', 'program-sort']) {
  document.getElementById(id).addEventListener('change', () => {
    programPage = 0;
    if (!programChoice.value) programStatus.textContent = 'Choose a program to see schools.';
    renderProgramResults();
  });
}
for (const id of ['program-query', 'program-zip']) {
  document.getElementById(id).addEventListener('input', () => {
    programOrigin = null;
    programOptions.hidden = true;
    programResultsElement.innerHTML = '';
    programMatches = [];
    programPrevious.disabled = true;
    programNext.disabled = true;
    programStatus.textContent = 'Search again to see results for these inputs.';
  });
}
programPrevious.addEventListener('click', () => { programPage--; renderProgramResults(); });
programNext.addEventListener('click', () => { programPage++; renderProgramResults(); });
programResultsElement.addEventListener('click', async event => {
  const button = event.target.closest('[data-save-program-school]');
  if (!button) return;
  const result = programMatches.find(item => item.id === button.dataset.saveProgramSchool);
  if (!result) { notify('This school is no longer in the results. Search again.', true); return; }
  const { id, school } = result;
  if (data.college.some(item => item.scorecardId === id)) { notify('This college is already saved.'); return; }
  const title = window.nextChapterProgramData.programs[programChoice.value][0];
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    scorecardId: id, name: school[0], location: [school[1], school[2]].filter(Boolean).join(', '),
    category: 'Not sure yet', status: 'Researching', url: collegeWebsite(school[6]) || collegeWebsite(school[5]),
    pathways: [], studyArea: '',
    notes: `IPEDS reported ${title} in 2024–25 (school ID ${id}). Verify current program, location, costs, and aid with the school.`
  };
  if (await saveData({ ...data, college: [...data.college, entry], ...guidedCollegeSelection(entry) })) {
    render();
    if (data.guideCollegeId === entry.id) document.getElementById('coach-colleges').scrollIntoView({ block: 'center' });
    notify('College saved. Verify the program with the school.');
  }
});
window.addEventListener('next-chapter-data-change', renderProgramResults);
