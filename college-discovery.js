'use strict';

const SCORECARD_URL = 'https://api.data.gov/ed/collegescorecard/v1/schools.json';
const SCORECARD_FIELDS = 'id,school.name,school.city,school.state,school.school_url';
const SCORECARD_PAGE_SIZE = 20;
let collegeResults = [];
let collegeSearch = null;
let collegePage = 0;
let collegeTotal = 0;
let collegeSearching = false;
const collegeStatus = document.getElementById('college-search-status');
const collegeResultsElement = document.getElementById('college-search-results');
const collegePrev = document.getElementById('college-search-prev');
const collegeNext = document.getElementById('college-search-next');
const collegeSearchFields = ['college-search-name', 'college-search-city', 'college-search-state', 'college-search-zip', 'college-search-distance'];

function collegeWebsite(value) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (/^https?:\/\//i.test(text)) return safeURL(text);
  if (!/^[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(text)) return '';
  return safeURL(`https://${text}`);
}

function renderCollegeResults() {
  collegePrev.disabled = collegeSearching || !collegeSearch || collegePage === 0;
  collegeNext.disabled = collegeSearching || !collegeSearch || (collegePage + 1) * SCORECARD_PAGE_SIZE >= collegeTotal;
  collegeResultsElement.innerHTML = collegeResults.map(school => {
    const id = String(school.id);
    const location = [school['school.city'], school['school.state']].filter(value => typeof value === 'string' && value.trim()).join(', ');
    const url = collegeWebsite(school['school.school_url']);
    const saved = data.college.some(entry => entry.scorecardId === id);
    return `<article class="item-card"><div class="eyebrow muted">${escapeHTML(location || 'LOCATION NOT LISTED')}</div>
      <h3>${escapeHTML(school['school.name'])}</h3>
      <p>U.S. Department of Education College Scorecard listing. Verify program availability and application details with the school.</p>
      ${url ? `<a class="small-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Visit school website ↗</a>` : '<p>School website not listed.</p>'}
      <div class="item-actions"><button type="button" data-save-college-result="${escapeHTML(id)}" ${saved ? 'disabled' : ''}>${saved ? 'Saved' : 'Save college'}</button></div></article>`;
  }).join('');
}

async function searchColleges(query, page) {
  if (collegeSearching) return;
  collegeSearching = true;
  document.getElementById('college-search-button').disabled = true;
  collegeSearchFields.forEach(id => { document.getElementById(id).disabled = true; });
  renderCollegeResults();
  collegeStatus.textContent = 'Searching College Scorecard...';
  const params = new URLSearchParams({ api_key: 'DEMO_KEY', fields: SCORECARD_FIELDS, per_page: String(SCORECARD_PAGE_SIZE), page: String(page), 'school.operating': '1' });
  if (query.name) params.set('school.name', query.name);
  if (query.city) params.set('school.city', query.city);
  if (query.state) params.set('school.state', query.state);
  if (query.zip) {
    params.set('zip', query.zip);
    params.set('distance', `${query.distance}mi`);
  }
  try {
    const response = await fetch(`${SCORECARD_URL}?${params}`, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (response.status === 429) throw new Error('The demonstration key has reached its request limit. Try later or use College Scorecard directly.');
    if (!response.ok) throw new Error(`College Scorecard returned HTTP ${response.status}. Try again or use College Scorecard directly.`);
    const payload = await response.json();
    if (!Array.isArray(payload.results) || !payload.metadata || !Number.isInteger(payload.metadata.total) || payload.metadata.total < 0 ||
        payload.results.some(item => !item || !Number.isSafeInteger(item.id) || item.id <= 0 || typeof item['school.name'] !== 'string' || !item['school.name'].trim())) {
      throw new Error('College Scorecard returned unrecognized results.');
    }
    collegeSearch = query;
    collegePage = page;
    collegeTotal = payload.metadata.total;
    collegeResults = payload.results;
    collegeStatus.textContent = collegeResults.length ?
      `Showing ${page * SCORECARD_PAGE_SIZE + 1}–${page * SCORECARD_PAGE_SIZE + collegeResults.length} of ${collegeTotal} schools. Verify details with the school.` :
      page ? 'No schools found on this page. Go back or search again.' : 'No schools found. Try a different name or state.';
  } catch (error) {
    console.error('Unable to search College Scorecard:', error);
    collegeSearch = null;
    collegeResults = [];
    collegeTotal = 0;
    collegeStatus.textContent = error instanceof TypeError ?
      'Could not reach College Scorecard. Check your connection or use the website directly.' : error.message;
  } finally {
    collegeSearching = false;
    document.getElementById('college-search-button').disabled = false;
    collegeSearchFields.forEach(id => { document.getElementById(id).disabled = false; });
    renderCollegeResults();
  }
}

document.getElementById('college-search-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = document.getElementById('college-search-name').value.trim();
  const city = document.getElementById('college-search-city').value.trim();
  const state = document.getElementById('college-search-state').value.trim().toUpperCase();
  const zip = document.getElementById('college-search-zip').value.trim();
  const distance = document.getElementById('college-search-distance').value;
  if (!name && !city && !state && !zip) {
    collegeStatus.textContent = 'Enter a name, city, state, or ZIP code to search.';
    return;
  }
  if (state && !US_REGIONS.has(state)) {
    collegeStatus.textContent = 'Enter a valid two-letter U.S. state or territory abbreviation.';
    document.getElementById('college-filter-summary').parentElement.open = true;
    document.getElementById('college-search-state').focus();
    return;
  }
  if (zip && !/^\d{5}$/.test(zip)) {
    collegeStatus.textContent = 'Enter a five-digit ZIP code.';
    document.getElementById('college-filter-summary').parentElement.open = true;
    document.getElementById('college-search-zip').focus();
    return;
  }
  searchColleges({ name, city, state, zip, distance }, 0);
});

for (const id of collegeSearchFields) {
  document.getElementById(id).addEventListener(id === 'college-search-distance' ? 'change' : 'input', () => {
    if (!collegeSearch) return;
    collegeSearch = null;
    collegeResults = [];
    collegeTotal = 0;
    collegeStatus.textContent = 'Search again to see results for these inputs.';
    renderCollegeResults();
  });
}
collegePrev.addEventListener('click', () => searchColleges(collegeSearch, collegePage - 1));
collegeNext.addEventListener('click', () => searchColleges(collegeSearch, collegePage + 1));
collegeResultsElement.addEventListener('click', async event => {
  const button = event.target.closest('[data-save-college-result]');
  if (!button) return;
  const school = collegeResults.find(item => String(item.id) === button.dataset.saveCollegeResult);
  if (!school) { notify('This school is no longer in the results. Search again.', true); return; }
  const scorecardId = String(school.id);
  if (data.college.some(item => item.scorecardId === scorecardId)) { notify('This college is already saved.'); return; }
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    scorecardId, name: school['school.name'],
    location: [school['school.city'], school['school.state']].filter(value => typeof value === 'string' && value.trim()).join(', '),
    category: 'Not sure yet', status: 'Researching', url: collegeWebsite(school['school.school_url']),
    pathways: [], studyArea: '',
    notes: `College Scorecard listing (school ID ${scorecardId}), retrieved ${localDate()}. Verify details with the school.`
  };
  if (await saveData({ ...data, college: [...data.college, entry], ...guidedCollegeSelection(entry) })) {
    render();
    if (data.guideCollegeId === entry.id) document.getElementById('coach-colleges').scrollIntoView({ block: 'center' });
    notify('College saved. Verify details with the school.');
  }
});
window.addEventListener('next-chapter-data-change', renderCollegeResults);
