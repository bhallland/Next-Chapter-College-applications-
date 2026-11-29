'use strict';

const texasPrograms = [
  {
    id: 'tx-first-scholarship',
    name: 'Texas First Scholarship',
    provider: 'Texas Higher Education Coordinating Board',
    type: 'Scholarship',
    summary: 'For qualifying Texas students who graduate early with a Texas First Diploma; the award is used at an eligible Texas public institution.',
    residency: 'Texas residency is among the listed requirements.',
    school: 'The scholarship applies at an eligible Texas public institution where the student is admitted.',
    other: 'Early high-school graduation, a Texas First Diploma, academic criteria, and other requirements apply. Ask a school counselor to verify eligibility.',
    application: 'Check the official program page and speak with a school counselor about the diploma and scholarship.',
    url: 'https://www.highered.texas.gov/the-texas-first-program/'
  },
  {
    id: 'tx-leadership-scholars',
    name: 'Texas Leadership Scholars',
    provider: 'Texas Higher Education Coordinating Board',
    type: 'Scholarship',
    summary: 'A program for high-achieving students with demonstrated financial need and leadership, attending a participating Texas public university.',
    residency: 'Confirm residency and other eligibility requirements with the program.',
    school: 'The award is associated with participating Texas public universities; check the current institution list.',
    other: 'The program is aimed at Texas high-school graduates. Financial need, academic achievement, leadership, and other requirements apply.',
    application: 'Visit the program site for participating universities and application information.',
    url: 'https://texasleadershipscholars.org/',
    source: 'https://www.highered.texas.gov/tx-leadership-scholars-program/'
  },
  {
    id: 'tx-texas-grant',
    name: 'TEXAS Grant',
    provider: 'Texas Higher Education Coordinating Board',
    type: 'Grant',
    summary: 'Need-based aid for eligible students attending a qualifying Texas public university or health-related institution; funding is limited.',
    residency: 'The institution must classify the student as a Texas resident.',
    school: 'The grant is for eligible Texas public universities or health-related institutions; confirm that your school participates.',
    other: 'Financial need, enrollment, education history, and other eligibility rules apply. Ask the school’s financial aid office for current requirements and deadlines.',
    application: 'Consult your school’s financial aid office and review the FAFSA or TASFA guidance; the state advises students who complete a FAFSA not to also complete a TASFA.',
    url: 'https://comptroller.texas.gov/programs/education/msp/funding/aid/view/txtexas/',
    source: 'https://www.highered.texas.gov/students-families/'
  }
];

function texasComparison() {
  const residency = (data.profile.scholarshipResidency || '').trim().toUpperCase();
  const school = (data.profile.schoolState || '').trim().toUpperCase();
  const residencyNote = !US_REGIONS.has(residency) ?
    'Residency: not provided for comparison; see the program’s requirements.' :
    residency === 'TX' ?
      'Residency: you entered TX; the provider or institution must determine eligibility.' :
      'Residency: you entered another state; check this program’s residency rules.';
  const schoolNote = !US_REGIONS.has(school) ?
    'School state: not provided for comparison; check eligible institutions.' :
    school === 'TX' ?
      'School state: you entered TX; check whether the specific institution participates.' :
      'School state: you entered another state; check where this award can be used.';
  return [residencyNote, schoolNote];
}

function renderTexas() {
  document.getElementById('texas-list').innerHTML = texasPrograms.map(item => {
    const saved = data.scholarship.some(entry => entry.directoryId === item.id);
    return `<article class="item-card discovery-card"><div class="eyebrow muted">${escapeHTML(item.provider)}</div>
      <h3>${escapeHTML(item.name)}</h3><div class="meta">${badge(item.type)}${badge('Window unconfirmed')}</div>
      <p>${escapeHTML(item.summary)}</p>
      <div class="fit-notes"><strong>State comparison · not an eligibility decision</strong><ul>${texasComparison().map(note => `<li>${escapeHTML(note)}</li>`).join('')}</ul></div>
      <details><summary>Requirements and how to start</summary><ul>
        <li>${escapeHTML(item.residency)}</li><li>${escapeHTML(item.school)}</li><li>${escapeHTML(item.other)}</li><li>${escapeHTML(item.application)}</li>
      </ul></details>
      <a class="button primary apply-link" href="${escapeHTML(item.url)}" target="_blank" rel="noopener noreferrer">Official program information ↗</a>
      <div class="item-actions">${item.source ? `<a href="${escapeHTML(item.source)}" target="_blank" rel="noopener noreferrer">State source ↗</a>` : ''}
      <button type="button" data-save-texas="${escapeHTML(item.id)}" ${saved ? 'disabled' : ''}>${saved ? 'Saved' : 'Save opportunity'}</button></div></article>`;
  }).join('');
}

async function saveTexas(id) {
  const item = texasPrograms.find(program => program.id === id);
  if (!item) { notify('This opportunity could not be found.', true); return; }
  if (data.scholarship.some(entry => entry.directoryId === id)) { notify('This opportunity is already saved.'); return; }
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    directoryId: item.id, name: item.name, provider: item.provider, status: 'Researching',
    amount: '', deadline: '', url: item.url, pathways: [], studyArea: '',
    notes: [item.summary, item.residency, item.school, item.other, item.application,
      'Static program information checked November 29, 2026. Verify current rules and application dates.'].join('\n')
  };
  if (await saveData({ ...data, scholarship: [...data.scholarship, entry] })) {
    render();
    renderTexas();
    notify('Opportunity saved. Verify current rules with the provider.');
  }
}

document.getElementById('profile-form').addEventListener('submit', renderTexas);
window.addEventListener('next-chapter-profile-change', renderTexas);
document.addEventListener('click', event => {
  const save = event.target.closest('[data-save-texas]');
  if (save) saveTexas(save.dataset.saveTexas);
  if (event.target.closest('[data-delete="scholarship"]')) renderTexas();
});
renderTexas();
