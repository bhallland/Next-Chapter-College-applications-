'use strict';

const STORAGE_KEY = 'next-chapter-data-v1';
const types = ['college', 'scholarship', 'task', 'essay'];
const emptyData = () => ({ college: [], scholarship: [], task: [], essay: [], activity: [], profile: {} });
let data = emptyData();
let editing = null;
let noticeTimer;
let hasSavedData = false;
let savedSnapshot = null;
let planningKey = null;
let planningSalt = null;
let savingPlanning = false;

const pathways = ['First-year undergraduate', 'Transfer undergraduate', 'Certificate or career training', 'Graduate', 'Other'];
const fitFields = [
  { name: 'pathways', label: 'Pathways listed by provider', type: 'checkboxes', options: pathways },
  { name: 'studyArea', label: 'Relevant field of study', placeholder: 'One field to compare, e.g. Nursing' }
];
const fields = {
  college: [
    { name: 'name', label: 'College name', required: true, placeholder: 'e.g. State University' },
    { name: 'location', label: 'Location', placeholder: 'City, state' },
    { name: 'category', label: 'List category', options: ['Not sure yet', 'Reach', 'Target', 'Likely'] },
    { name: 'status', label: 'Application status', options: ['Researching', 'Planning to apply', 'In progress', 'Submitted', 'Accepted', 'Waitlisted', 'Not admitted'] },
    { name: 'entryTerm', label: 'Entry term or school year', placeholder: 'e.g. Fall 2027' },
    { name: 'applicationRound', label: 'Application round or pathway', placeholder: 'e.g. Regular decision, transfer, rolling' },
    { name: 'applicationOpens', label: 'Application opens', type: 'date' },
    { name: 'deadline', label: 'Application deadline', type: 'date' },
    { name: 'decisionDate', label: 'Expected decision date, if published', type: 'date' },
    { name: 'decisionWindow', label: 'Decision timing or rolling policy', placeholder: 'e.g. By April, or rolling; verify with school' },
    { name: 'replyDeadline', label: 'Enrollment response deadline, if known', type: 'date' },
    { name: 'timelineSource', label: 'Source for these dates', type: 'url', placeholder: 'https://...' },
    { name: 'timelineChecked', label: 'Date you checked the timeline', type: 'date' },
    { name: 'url', label: 'Application or college link', type: 'url', placeholder: 'https://...' },
    { name: 'cost', label: 'Estimated annual cost', placeholder: 'e.g. $25,000 after aid' },
    ...fitFields,
    { name: 'annualCost', label: 'Estimated annual net cost for comparison ($)', type: 'number', placeholder: 'Optional; verify your estimate' },
    { name: 'notes', label: 'Notes for comparison', type: 'textarea', placeholder: 'Programs, campus, fit, financial aid...' }
  ],
  scholarship: [
    { name: 'name', label: 'Scholarship name', required: true },
    { name: 'provider', label: 'Provider' },
    { name: 'amount', label: 'Award amount', placeholder: 'e.g. $2,500' },
    { name: 'deadline', label: 'Deadline', type: 'date' },
    { name: 'status', label: 'Status', options: ['Researching', 'Planning to apply', 'In progress', 'Submitted', 'Awarded', 'Not awarded'] },
    { name: 'url', label: 'Scholarship information link', type: 'url', placeholder: 'https://...' },
    { name: 'applicationUrl', label: 'Direct application link, if known', type: 'url', placeholder: 'https://...' },
    ...fitFields,
    { name: 'notes', label: 'Eligibility and notes', type: 'textarea', placeholder: 'Requirements, materials, and questions to check...' }
  ],
  task: [
    { name: 'name', label: 'Task', required: true, placeholder: 'e.g. Ask for a recommendation' },
    { name: 'deadline', label: 'Due date', type: 'date' },
    { name: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Anything you want to remember...' }
  ],
  essay: [
    { name: 'name', label: 'Draft title', required: true, placeholder: 'e.g. Personal statement' },
    { name: 'prompt', label: 'Prompt or purpose', type: 'textarea', placeholder: 'What are you responding to?' },
    { name: 'draft', label: 'Your draft', type: 'textarea', className: 'draft', placeholder: 'Start wherever you are...' }
  ],
  activity: [
    { name: 'name', label: 'Activity or involvement', required: true, placeholder: 'e.g. Community garden' },
    { name: 'organization', label: 'Organization or group', placeholder: 'Optional' },
    { name: 'role', label: 'Role or position', placeholder: 'e.g. Volunteer coordinator' },
    { name: 'start', label: 'Start month', type: 'month' },
    { name: 'end', label: 'End month (leave blank if ongoing or unknown)', type: 'month' },
    { name: 'hours', label: 'Approximate hours per week', type: 'number', max: 168, step: 'any' },
    { name: 'weeks', label: 'Approximate weeks per year', type: 'number', max: 52, step: 'any' },
    { name: 'notes', label: 'Responsibilities and accomplishments', type: 'textarea', placeholder: 'What did you do, contribute, or learn?' }
  ]
};

const titles = { college: 'college', scholarship: 'scholarship', task: 'task', essay: 'essay draft', activity: 'activity' };
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

function notify(message, error = false) {
  const notice = document.getElementById('notice');
  notice.textContent = message;
  notice.className = error ? 'visible error' : 'visible';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.className = ''; }, 6000);
}

function normalizePlanningData(parsed) {
  if (!parsed || typeof parsed !== 'object' || types.some(type => !Array.isArray(parsed[type]))) {
    throw new Error('Unrecognized saved data.');
  }
  if (parsed.profile !== undefined && (!parsed.profile || typeof parsed.profile !== 'object' || Array.isArray(parsed.profile))) {
    throw new Error('Unrecognized profile data.');
  }
  if (parsed.activity !== undefined && !Array.isArray(parsed.activity)) {
    throw new Error('Unrecognized activity data.');
  }
  return { ...parsed, profile: parsed.profile || {}, activity: parsed.activity || [] };
}

function reportStorageConflict() {
  document.body.classList.add('storage-conflict');
  const warning = document.getElementById('storage-warning');
  warning.hidden = false;
  warning.textContent = 'Saved work changed in another tab. This tab cannot save until you reload it. Copy any unsaved writing somewhere private first; reloading discards unsaved changes.';
  const editorWarning = document.getElementById('editor-storage-warning');
  editorWarning.textContent = warning.textContent;
  editorWarning.hidden = false;
  notify('Another tab changed saved work. Copy unsaved writing, then reload this tab.', true);
}

async function saveData(next) {
  if (!planningKey) {
    notify('Unlock your planning information before saving.', true);
    return false;
  }
  if (savingPlanning) {
    notify('A save is still in progress. Please try again.', true);
    return false;
  }
  if (document.body.classList.contains('storage-unavailable')) {
    notify('Changes are disabled because saved data could not be read.', true);
    return false;
  }
  if (document.body.classList.contains('storage-conflict')) {
    notify('Another tab changed saved work. Copy unsaved writing, then reload this tab.', true);
    return false;
  }
  savingPlanning = true;
  try {
    const saved = JSON.stringify(await planningCrypto.encrypt(planningKey, planningSalt, next));
    if (localStorage.getItem(STORAGE_KEY) !== savedSnapshot) {
      reportStorageConflict();
      return false;
    }
    localStorage.setItem(STORAGE_KEY, saved);
    savedSnapshot = saved;
    const profileChanged = data.profile !== next.profile;
    data = next;
    hasSavedData = true;
    window.dispatchEvent(new Event('next-chapter-data-change'));
    if (profileChanged) window.dispatchEvent(new Event('next-chapter-profile-change'));
    return true;
  } catch (error) {
    console.error('Unable to save data:', error);
    notify('Could not save. Check your browser storage settings or available space.', true);
    return false;
  } finally {
    savingPlanning = false;
  }
}

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function displayDate(value) {
  if (!value) return 'No date set';
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return value;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function deadlineIsUrgent(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  const today = new Date(`${localDate()}T00:00:00Z`);
  return date.getTime() <= today.getTime() + 7 * 86400000;
}

function safeURL(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function confirmInsecureLink(event) {
  const link = event.target.closest('a[href]');
  if (link && link.protocol === 'http:' && link.origin !== location.origin && !confirm('This link uses an unencrypted HTTP connection. Others on the network may see or alter the page. Avoid entering personal information. Open it anyway?')) event.preventDefault();
}
document.addEventListener('click', confirmInsecureLink, true);
document.addEventListener('auxclick', confirmInsecureLink, true);

function empty(icon, title, description) {
  return `<div class="empty"><span class="empty-icon">${icon}</span><strong>${title}</strong>${description}</div>`;
}

function actions(type, item) {
  const checklist = ['college', 'scholarship'].includes(type) ? `<button type="button" data-checklist="${type}" data-id="${escapeHTML(item.id)}">Create checklist</button>` : '';
  const timeline = type === 'college' && (item.applicationOpens || item.deadline || item.decisionDate || item.replyDeadline) ?
    `<button type="button" data-timeline-tasks="${escapeHTML(item.id)}">Add timeline tasks</button>` : '';
  const guide = type === 'college' ? `<button type="button" data-guide-college="${escapeHTML(item.id)}">Plan with Braelynn</button>` : '';
  const prepare = type === 'scholarship' ? `<button type="button" data-prepare-scholarship="${escapeHTML(item.id)}">Prepare to apply</button>` : '';
  return `<div class="item-actions"><button type="button" data-edit="${type}" data-id="${escapeHTML(item.id)}">Edit</button>${checklist}${timeline}${guide}${prepare}<button type="button" class="delete" data-delete="${type}" data-id="${escapeHTML(item.id)}">Delete</button></div>`;
}

function badge(value) {
  return value ? `<span class="badge">${escapeHTML(value)}</span>` : '';
}

function scholarshipLinks(item, primary = false) {
  const application = safeURL(item.applicationUrl);
  const information = safeURL(item.url);
  const main = application || information;
  if (!main) return '<p>No link saved. Edit this scholarship to add one.</p>';
  const className = primary ? 'button primary apply-link' : 'small-link';
  return `<a class="${className}" href="${escapeHTML(main)}" target="_blank" rel="noopener noreferrer">${application ? 'Open application' : 'Open saved scholarship link'} ↗</a>
    ${application && information && application !== information ? `<p><a class="small-link" href="${escapeHTML(information)}" target="_blank" rel="noopener noreferrer">Scholarship information ↗</a></p>` : ''}`;
}

function collegeTimeline(item) {
  const source = safeURL(item.timelineSource);
  const fallback = safeURL(item.url);
  const checked = item.timelineChecked || '';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(checked) ? new Date(`${checked}T00:00:00Z`) : null;
  const validChecked = parsed && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === checked && checked <= localDate();
  const ageDays = validChecked ? (new Date(`${localDate()}T00:00:00Z`) - parsed) / 86400000 : null;
  const reminders = [];
  if (!item.deadline && !item.decisionDate && !item.decisionWindow) reminders.push('Application deadline and decision timing are not added; the school may use rolling or other dates.');
  if (!source) reminders.push('Add a link to the page where you checked the dates.');
  if (!validChecked) reminders.push('Add a valid date you checked these details.');
  else if (ageDays > 365) reminders.push('Last checked over a year ago; verify these dates again.');
  const details = [
    ['Entry term', item.entryTerm],
    ['Application round', item.applicationRound],
    ['Applications open', item.applicationOpens ? displayDate(item.applicationOpens) : 'Not added'],
    ['Application deadline', item.deadline ? displayDate(item.deadline) : 'Not added'],
    ['Decision timing', [item.decisionDate ? displayDate(item.decisionDate) : '', item.decisionWindow].filter(Boolean).join(' · ') || 'Not added'],
    ['Response deadline', item.replyDeadline ? displayDate(item.replyDeadline) : 'Not added'],
    ['Source checked', item.timelineChecked ? displayDate(item.timelineChecked) : 'Not added']
  ];
  return `<div class="fit-notes"><strong>Application timeline · your entries</strong><ul>${details.filter(([, value]) => value).map(([label, value]) => `<li>${escapeHTML(label)}: ${escapeHTML(value)}</li>`).join('')}</ul>
    <p>Dates vary by term, program, and application round. Verify current dates with the school; decision timing is not guaranteed.</p>
    ${reminders.length ? `<p><strong>Needs attention:</strong> ${escapeHTML(reminders.join(' '))}</p>` : ''}
    ${source ? `<a class="small-link" href="${escapeHTML(source)}" target="_blank" rel="noopener noreferrer">Check timeline source ↗</a>` :
      fallback ? `<a class="small-link" href="${escapeHTML(fallback)}" target="_blank" rel="noopener noreferrer">Open saved school or application link ↗</a>` : 'Add a school or timeline source link using Edit.'}
    </div>`;
}

function guidedCollegeSelection(item) {
  return ['program', 'school'].includes(data.guideGoal) ? { guideCollegeId: item.id } : {};
}

function opportunityTaskUpdates(type, previous, item) {
  const fieldsByStep = type === 'college' ?
    { 'timeline-open': 'applicationOpens', submit: 'deadline', 'timeline-decision': 'decisionDate', 'timeline-response': 'replyDeadline' } :
    { submit: 'deadline' };
  return data.task.filter(task => {
    const field = fieldsByStep[task.sourceStep];
    return field && task.sourceType === type && task.sourceId === item.id && !task.done &&
      (previous[field] || '') !== (item[field] || '') && (task.deadline || '') === (previous[field] || '');
  }).map(task => ({ task, date: item[fieldsByStep[task.sourceStep]] || '' }));
}

function fitNotes(type, item) {
  const profile = data.profile;
  const notes = [];
  if (!profile.pathway || !Array.isArray(item.pathways) || !item.pathways.length) {
    notes.push('Pathway: add your pathway and the provider’s listed pathways to compare.');
  } else if (item.pathways.includes(profile.pathway)) {
    notes.push('Pathway: the pathway you entered is among those listed.');
  } else {
    notes.push('Pathway: not among the pathways you entered for this opportunity; verify with the provider.');
  }
  if (!profile.studyArea?.trim() || !item.studyArea?.trim()) {
    notes.push('Field of study: add both fields to compare.');
  } else if (profile.studyArea.trim().toLowerCase() === item.studyArea.trim().toLowerCase()) {
    notes.push('Field of study: the entered wording matches.');
  } else {
    notes.push('Field of study: the wording differs; check related programs or eligibility.');
  }
  if (type === 'college') {
    if (profile.budget === undefined || profile.budget === '' || item.annualCost === undefined || item.annualCost === '') {
      notes.push('Cost: add your budget and an estimated annual net cost to compare.');
    } else if (Number(item.annualCost) <= Number(profile.budget)) {
      notes.push('Cost: the entered estimate is within your annual budget; verify actual costs and aid.');
    } else {
      notes.push('Cost: the entered estimate exceeds your annual budget; check costs and aid.');
    }
  }
  return `<div class="fit-notes"><strong>Fit notes · based only on what you entered</strong><ul>${notes.map(note => `<li>${escapeHTML(note)}</li>`).join('')}</ul></div>`;
}

async function createChecklist(type, id) {
  const item = data[type].find(entry => entry.id === id);
  if (!item) { notify('This item could not be found.', true); return; }
  const steps = [
    { key: 'requirements', name: `Verify requirements and eligibility: ${item.name}` },
    { key: 'materials', name: `Prepare required materials: ${item.name}` },
    { key: 'submit', name: `Review and submit application: ${item.name}`, deadline: item.deadline || '' }
  ];
  const additions = steps.filter(step => !data.task.some(task => task.sourceType === type && task.sourceId === id && task.sourceStep === step.key)).map(step => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: step.name, deadline: step.deadline || '', notes: 'Verify requirements and dates with the provider.', done: false,
    sourceType: type, sourceId: id, sourceStep: step.key
  }));
  if (!additions.length) { notify('This checklist already exists in your tasks.'); return; }
  if (await saveData({ ...data, task: [...data.task, ...additions] })) {
    render();
    notify(`Added ${additions.length} checklist ${additions.length === 1 ? 'task' : 'tasks'}.`);
  }
}

async function createTimelineTasks(id) {
  const item = data.college.find(entry => entry.id === id);
  if (!item) { notify('This college could not be found.', true); return; }
  const steps = [
    { key: 'timeline-open', name: `Check application opening: ${item.name}`, deadline: item.applicationOpens },
    { key: 'submit', name: `Review and submit application: ${item.name}`, deadline: item.deadline },
    { key: 'timeline-decision', name: `Check for admissions decision: ${item.name}`, deadline: item.decisionDate },
    { key: 'timeline-response', name: `Respond to admission offer if needed: ${item.name}`, deadline: item.replyDeadline }
  ];
  const additions = steps.filter(step => step.deadline && !data.task.some(task =>
    task.sourceType === 'college' && task.sourceId === id && task.sourceStep === step.key)).map(step => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name: step.name, deadline: step.deadline,
    notes: 'Date copied from your college timeline; verify with the school. Date changes require your confirmation.',
    done: false, sourceType: 'college', sourceId: id, sourceStep: step.key
  }));
  if (!additions.length) { notify('No new dated timeline tasks to add.'); return; }
  if (await saveData({ ...data, task: [...data.task, ...additions] })) {
    render();
    notify(`Added ${additions.length} timeline ${additions.length === 1 ? 'task' : 'tasks'}.`);
  }
}

function render() {
  document.getElementById('college-count').textContent = data.college.length;
  document.getElementById('scholarship-count').textContent = data.scholarship.length;
  document.getElementById('task-count').textContent = data.task.filter(task => !task.done).length;
  document.getElementById('essay-count').textContent = data.essay.length;
  const aidFirst = data.planningFocus === 'scholarships';
  const options = document.getElementById('find-options');
  options.insertBefore(document.getElementById(aidFirst ? 'find-aid' : 'find-schools'), options.firstElementChild);
  document.getElementById('find-intro').textContent = aidFirst ?
    'Start with ways to pay, or explore a program or school whenever you are ready.' :
    data.planningFocus === 'college' ? 'Start with a program or school, or explore ways to pay whenever you are ready.' :
      'Start wherever you are. You can explore a career, a school, or ways to pay.';
  const primary = document.getElementById('overview-primary-action');
  primary.dataset.open = aidFirst ? 'scholarship' : 'college';
  primary.innerHTML = aidFirst ? 'Save a scholarship <span>↗</span>' : 'Add a college <span>↗</span>';
  renderHelper();
  renderCoach();

  document.getElementById('activity-list').innerHTML = data.activity.length ? data.activity.map(item => `
    <article class="item-card"><div class="eyebrow muted">${escapeHTML(item.organization || 'ORGANIZATION NOT ADDED')}</div><h3>${escapeHTML(item.name)}</h3>
    ${item.role ? `<p><strong>Role:</strong> ${escapeHTML(item.role)}</p>` : ''}
    <p>${item.start || item.end ? `<strong>Dates:</strong> ${escapeHTML(item.start || 'Start not added')} to ${escapeHTML(item.end || 'ongoing or unknown')}<br>` : ''}
    ${item.hours !== undefined && item.hours !== '' ? `<strong>Hours per week:</strong> ${escapeHTML(item.hours)}<br>` : ''}
    ${item.weeks !== undefined && item.weeks !== '' ? `<strong>Weeks per year:</strong> ${escapeHTML(item.weeks)}` : ''}</p>
    ${item.notes ? `<p>${escapeHTML(item.notes).replace(/\n/g, '<br>')}</p>` : ''}${actions('activity', item)}</article>`).join('') :
    empty('✳', 'Your experiences matter.', 'Add an activity to keep the details ready for applications.');

  document.getElementById('college-list').innerHTML = data.college.length ? data.college.map(item => `
    <article class="item-card"><div class="eyebrow muted">${escapeHTML(item.location || 'LOCATION NOT ADDED')}</div><h3>${escapeHTML(item.name)}</h3>
    <div class="meta">${badge(item.category)}${badge(item.status)}</div>
    <p><strong>Deadline:</strong> ${escapeHTML(displayDate(item.deadline))}<br><strong>Annual cost:</strong> ${escapeHTML(item.cost || 'Not added')}</p>
    ${item.notes ? `<p>${escapeHTML(item.notes).replace(/\n/g, '<br>')}</p>` : ''}
    ${safeURL(item.url) ? `<a class="small-link" href="${escapeHTML(safeURL(item.url))}" target="_blank" rel="noopener noreferrer">Visit college ↗</a>` : ''}
    ${collegeTimeline(item)}${fitNotes('college', item)}${actions('college', item)}</article>`).join('') :
    empty('▤', 'Your list starts here.', 'Add a college to start comparing your options.');

  document.getElementById('scholarship-list').innerHTML = data.scholarship.length ? data.scholarship.map(item => {
    return `<article class="item-card"><div class="eyebrow muted">${escapeHTML(item.provider || 'PROVIDER NOT ADDED')}</div><h3>${escapeHTML(item.name)}</h3>
      <div class="meta">${badge(item.status)}${badge(item.amount)}</div><p><strong>Deadline:</strong> ${escapeHTML(displayDate(item.deadline))}</p>
      ${item.notes ? `<p>${escapeHTML(item.notes).replace(/\n/g, '<br>')}</p>` : ''}
      ${scholarshipLinks(item)}
      ${fitNotes('scholarship', item)}${actions('scholarship', item)}</article>`;
  }).join('') : empty('✧', 'Nothing saved just yet.', 'Find an opportunity above and save it here.');

  const orderedTasks = [...data.task].sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)) || (a.deadline || '9999').localeCompare(b.deadline || '9999'));
  document.getElementById('task-progress').textContent = `${data.task.filter(task => task.done).length} of ${data.task.length} tasks complete`;
  document.getElementById('task-list').innerHTML = orderedTasks.length ? orderedTasks.map(item => `
    <div class="task-row ${item.done ? 'done' : ''}"><input type="checkbox" data-toggle-task="${escapeHTML(item.id)}" aria-label="Mark ${escapeHTML(item.name)} complete" ${item.done ? 'checked' : ''}>
    <div class="task-info"><strong>${escapeHTML(item.name)}</strong><small>${item.deadline ? `Due ${escapeHTML(displayDate(item.deadline))}` : 'No due date'}${item.notes ? ` · ${escapeHTML(item.notes)}` : ''}</small></div>${actions('task', item)}</div>`).join('') :
    empty('☑', 'A fresh start.', 'Add a task or deadline to make your plan manageable.');

  document.getElementById('essay-list').innerHTML = data.essay.length ? data.essay.map(item => {
    const words = (item.draft || '').trim().split(/\s+/).filter(Boolean).length;
    return `<article class="item-card"><div class="eyebrow muted">YOUR DRAFT</div><h3>${escapeHTML(item.name)}</h3><div class="meta">${badge(`${words} ${words === 1 ? 'word' : 'words'}`)}</div>
      <p>${escapeHTML(item.prompt || 'No prompt added yet.')}</p>${actions('essay', item)}</article>`;
  }).join('') : empty('▧', 'Your story belongs here.', 'Start a draft, even if it is just a few ideas.');

  const deadlines = [
    ...data.task.filter(item => !item.done).map(item => ({ ...item, kind: 'Task' })),
    ...data.college.filter(item => !['Submitted', 'Accepted', 'Waitlisted', 'Not admitted'].includes(item.status)).map(item => ({ ...item, kind: 'College' })),
    ...data.scholarship.filter(item => !['Submitted', 'Awarded', 'Not awarded'].includes(item.status)).map(item => ({ ...item, kind: 'Scholarship' }))
  ].filter(item => item.deadline).sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 4);
  document.getElementById('upcoming-list').innerHTML = deadlines.length ? deadlines.map(item =>
    `<div class="upcoming-item"><strong>${escapeHTML(item.name)} <span>· ${item.kind}</span></strong><span>${item.deadline < localDate() ? 'Overdue · ' : ''}${escapeHTML(displayDate(item.deadline))}</span></div>`
  ).join('') : empty('◷', 'Nothing on the calendar yet.', 'Add a deadline and it will show up here.');
}

function coachAction(suggestion, primary = false) {
  const className = primary ? 'button primary' : 'small-link';
  const label = `${escapeHTML(suggestion.action)} ↗`;
  if (suggestion.focus) return `<button type="button" class="${className}" data-guide-focus="${escapeHTML(suggestion.focus)}">${label}</button>`;
  if (suggestion.href) return `<a class="${className}" href="${escapeHTML(suggestion.href)}">${label}</a>`;
  if (suggestion.checklist) return `<button type="button" class="${className}" data-checklist="${suggestion.checklist.type}" data-id="${escapeHTML(suggestion.checklist.id)}">${label}</button>`;
  if (suggestion.edit) return `<button type="button" class="${className}" data-edit="${suggestion.edit.type}" data-id="${escapeHTML(suggestion.edit.id)}">${label}</button>`;
  return `<button type="button" class="${className}" data-open="${suggestion.open}">${label}</button>`;
}

function renderCoach() {
  if (document.body.classList.contains('storage-unavailable')) {
    document.getElementById('next-action').innerHTML = '<div class="coach-heading"><span class="coach-avatar" aria-hidden="true">B</span><div><div class="eyebrow">BRAELYNN · YOUR COACH</div><h2>Let’s protect your work.</h2><p>Your saved information could not be read, so I can’t suggest next steps yet. Check the storage warning above.</p></div></div>';
    for (const page of ['profile', 'helper', 'opportunities', 'colleges', 'scholarships', 'tasks', 'essays']) {
      document.getElementById(`coach-${page}`).innerHTML = '<span class="coach-avatar" aria-hidden="true">B</span><div><strong>Braelynn’s tip</strong><p>Saved information could not be read. Changes are disabled to protect it; check the storage warning on the overview.</p><a class="small-link" href="#overview">See storage warning ↗</a></div>';
    }
    return;
  }
  const pending = [
    ...data.task.filter(item => !item.done).map(item => ({ item, kind: 'task' })),
    ...data.college.filter(item => item.deadline && !['Submitted', 'Accepted', 'Waitlisted', 'Not admitted'].includes(item.status)).map(item => ({ item, kind: 'college' })),
    ...data.scholarship.filter(item => item.deadline && !['Submitted', 'Awarded', 'Not awarded'].includes(item.status)).map(item => ({ item, kind: 'scholarship' }))
  ].sort((a, b) => (a.item.deadline || '9999').localeCompare(b.item.deadline || '9999'));
  const active = [
    ...data.college.filter(item => !['Submitted', 'Accepted', 'Waitlisted', 'Not admitted'].includes(item.status)).map(item => ({ item, type: 'college' })),
    ...data.scholarship.filter(item => !['Submitted', 'Awarded', 'Not awarded'].includes(item.status)).map(item => ({ item, type: 'scholarship' }))
  ];
  const needsChecklist = active.find(({ item, type }) => !data.task.some(task =>
    task.sourceType === type && task.sourceId === item.id && ['requirements', 'materials'].includes(task.sourceStep)));
  const needsProfile = !data.profile.pathway?.trim() || !data.profile.studyArea?.trim();
  const suggestions = [];
  const urgent = pending.find(({ item }) => deadlineIsUrgent(item.deadline));
  if (pending.length) {
    const { item, kind } = urgent || pending[0];
    const date = item.deadline ? `${item.deadline < localDate() ? 'Overdue' : 'Due'} ${displayDate(item.deadline)}` : 'No due date';
    suggestions.push({ title: item.name, reason: `${date} · ${kind === 'task' ? 'Your next unfinished task.' : `Saved ${kind} deadline; verify it with the provider.`}`, action: kind === 'task' ? 'Go to tasks' : 'Review opportunity', href: kind === 'task' ? '#tasks' : '#opportunities' });
  }
  if (!data.college.length) suggestions.push({ title: 'Explore a college', reason: 'Start with one school that interests you. You can compare details as you learn more.', action: 'Find colleges', href: '#colleges' });
  if (!data.scholarship.length) suggestions.push({ title: 'Look for scholarships', reason: 'Explore state aid and search resources, then save an opportunity to review.', action: 'Explore scholarships', href: '#scholarships' });
  if (needsChecklist) suggestions.push({ title: `Plan for ${needsChecklist.item.name}`, reason: 'Create a starter checklist, then adjust it to the provider’s actual requirements.', action: 'Create checklist', checklist: { type: needsChecklist.type, id: needsChecklist.item.id } });
  if (needsProfile) suggestions.push({ title: 'Share your interests', reason: 'Adding a pathway or field of interest can make comparisons more useful. Both are optional.', action: 'Update profile', href: '#profile' });
  if (!data.activity.length && !data.profile.activities?.trim()) suggestions.push({ title: 'Remember an experience', reason: 'Clubs, work, volunteering, and family responsibilities can all be worth noting.', action: 'Add an activity', open: 'activity' });
  if (!data.essay.length) suggestions.push({ title: 'Collect your ideas', reason: 'If an application asks for writing, start a draft or save a few ideas.', action: 'Start a draft', open: 'essay' });
  if (!suggestions.length) suggestions.push({ title: 'Review your options', reason: 'Check requirements and deadlines with each provider, then choose your next step.', action: 'See opportunities', href: '#opportunities' });

  const guidedSchool = data.college.find(item => item.id === data.guideCollegeId);
  let guided;
  if (guidedSchool && ['program', 'school', 'plan'].includes(data.guideGoal)) {
    const hasChecklist = data.task.some(task => task.sourceType === 'college' && task.sourceId === guidedSchool.id && ['requirements', 'materials'].includes(task.sourceStep));
    guided = !guidedSchool.timelineChecked || (!guidedSchool.deadline && !guidedSchool.decisionDate && !guidedSchool.decisionWindow) ?
      { title: `Check dates for ${guidedSchool.name}`, reason: 'Open the school link, verify the dates for your program and term, then record what you find. Rolling dates are okay.', action: 'Edit school timeline', edit: { type: 'college', id: guidedSchool.id } } :
      !hasChecklist ?
        { title: `Make a plan for ${guidedSchool.name}`, reason: 'Create a starter checklist and adjust it to the school’s requirements.', action: 'Create checklist', checklist: { type: 'college', id: guidedSchool.id } } :
        { title: `Continue your plan for ${guidedSchool.name}`, reason: 'Review your tasks and check current details with the school.', action: 'Go to tasks', href: '#tasks' };
  } else if (data.guideGoal === 'program') {
    guided = { title: 'Find a program', reason: 'Search for a career and ZIP, choose a reported program, then save a school to plan your next steps.', action: 'Start program search', focus: 'program-query' };
  } else if (data.guideGoal === 'school') {
    guided = { title: 'Find a school', reason: 'Search by name or location, or add a school yourself. Save one to plan your next steps.', action: 'Start school search', focus: 'college-search-name' };
  } else if (data.guideGoal === 'aid') {
    guided = { title: 'Explore ways to pay', reason: 'Explore state aid or scholarships, verify the provider’s details, and save an opportunity.', action: 'Explore scholarships', href: '#scholarships' };
  } else if (data.guideGoal === 'plan') {
    guided = { title: 'Choose a school to plan', reason: 'Use Plan with Braelynn on a saved school, or find and save one first.', action: 'See colleges', href: '#colleges' };
  }
  const focusedType = data.planningFocus === 'college' ? 'college' : data.planningFocus === 'scholarships' ? 'scholarship' : '';
  const focusedChecklist = focusedType && active.find(({ item, type }) => type === focusedType && !data.task.some(task =>
    task.sourceType === type && task.sourceId === item.id && ['requirements', 'materials'].includes(task.sourceStep)));
  const focusedPending = focusedType && pending.find(({ item, kind }) => kind === focusedType || (kind === 'task' && item.sourceType === focusedType));
  const focusSuggestion = focusedType && !data[focusedType].length ?
    suggestions.find(suggestion => suggestion.title === (focusedType === 'college' ? 'Explore a college' : 'Look for scholarships')) :
    focusedChecklist ? { title: `Plan for ${focusedChecklist.item.name}`, reason: 'Create a starter checklist, then adjust it to the provider’s actual requirements.', action: 'Create checklist', checklist: { type: focusedType, id: focusedChecklist.item.id } } :
    focusedPending ? { title: focusedPending.item.name, reason: `${focusedPending.item.deadline ? `Due ${displayDate(focusedPending.item.deadline)}` : 'No due date'} · Review your next step.`, action: focusedPending.kind === 'task' ? 'Go to tasks' : 'Review opportunity', href: focusedPending.kind === 'task' ? '#tasks' : '#opportunities' } :
    focusedType ? { title: focusedType === 'college' ? 'Review your schools' : 'Review your scholarships', reason: 'Check requirements and deadlines with each provider.', action: 'See saved opportunities', href: '#opportunities' } : null;
  const main = urgent ? suggestions[0] : guided || focusSuggestion || suggestions[0];
  const alternatives = [guided, ...suggestions].filter((suggestion, index, list) =>
    suggestion && suggestion.title !== main.title && list.findIndex(other => other && other.title === suggestion.title) === index);
  document.getElementById('next-action').innerHTML = `<div class="coach-heading"><span class="coach-avatar" aria-hidden="true">B</span><div><div class="eyebrow">BRAELYNN · YOUR COACH</div><h2>Let's take the next step.</h2><p>I'm your in-app guide. My suggestions use what you've saved here; I'm not a live person or AI.</p></div></div>
    ${document.getElementById('welcome-setup').hidden ? `<label class="field coach-focus"><span>What are you working on?</span><select id="planning-focus">
      ${[['', 'Not sure yet'], ['college', 'Applying to college or training'], ['scholarships', 'Finding scholarships'], ['both', 'Both']].map(([value, label]) => `<option value="${value}" ${data.planningFocus === value || (!data.planningFocus && !value) ? 'selected' : ''}>${label}</option>`).join('')}
    </select></label>` : ''}
    <div class="coach-goals"><strong>Choose a specific next step (optional)</strong><div>
      ${[['program', 'Find a program'], ['school', 'Find a school'], ['aid', 'Find financial aid'], ['plan', 'Plan for a school']].map(([value, label]) => `<button type="button" data-guide-choice="${value}" aria-pressed="${data.guideGoal === value}">${label}</button>`).join('')}
    </div></div>
    <div class="coach-main"><div><div class="eyebrow muted">A SUGGESTED NEXT STEP</div><h3>${escapeHTML(main.title)}</h3><p>${escapeHTML(main.reason)}</p></div>${coachAction(main, true)}</div>
    ${alternatives.length ? `<details class="coach-alternatives"><summary>More ideas</summary>${alternatives.slice(0, 2).map(suggestion => `<div><span>${escapeHTML(suggestion.title)}</span>${coachAction(suggestion)}</div>`).join('')}</details>` : ''}
    <p class="coach-disclaimer">You decide what to do. Verify requirements and deadlines with each provider.</p>`;

  const tips = {
    profile: needsProfile ?
      { text: 'Start with your pathway or an interest if you know it. Every detail is optional; save only what you are comfortable keeping on this device.' } :
      !data.activity.length && !data.profile.activities?.trim() ?
        { text: 'Your experiences can help you prepare applications. Add a club, job, service, or family responsibility if you would like.', action: 'Add an activity', open: 'activity' } :
        { text: 'Keep your details current, and save the profile before using answers in an application.' },
    opportunities: !data.college.length && !data.scholarship.length ?
      { text: 'Start with one option. Explore colleges or scholarships, then save anything you want to investigate.', action: 'Explore scholarships', href: '#scholarships' } :
      { text: 'Compare the details you have, then open the provider’s site to verify eligibility, requirements, and dates.' },
    colleges: guidedSchool && ['program', 'school', 'plan'].includes(data.guideGoal) ?
      { text: `${guided.reason} Open My plan for your next guided step.`, action: guided.action, edit: guided.edit, checklist: guided.checklist, href: guided.href } :
      data.guideGoal === 'program' ?
        { text: 'Start with a career and ZIP below, choose a reported program, then save a school. Braelynn will help you plan after you save.' } :
        data.guideGoal === 'school' ?
          { text: 'Search for a school below or add one yourself. After you save it, Braelynn will help you plan.' } :
          data.guideGoal === 'plan' ?
            { text: 'Choose Plan with Braelynn on a saved school, or find and save a school first.' } :
      !data.college.length ?
      { text: 'Curious about a school? Add it here, or use College Scorecard below to find one.', action: 'Add a college', open: 'college' } :
      { text: 'Use Edit to add verified deadlines, costs, and program details. Create a checklist when you are ready to plan.' },
    scholarships: !data.scholarship.length ?
      { text: 'Try your state aid resource and the search options below. Save a scholarship after checking its provider and requirements.' } :
      { text: 'For each saved award, check the provider’s current requirements and deadline before applying.' },
    tasks: data.task.some(task => !task.done) ?
      { text: 'Choose a manageable task below. Check it off when it is done, or edit the date if your plan changes.' } :
      needsChecklist ?
        { text: `Make a starting plan for ${needsChecklist.item.name}. You can edit the generated steps and dates.`, action: 'Create checklist', checklist: { type: needsChecklist.type, id: needsChecklist.item.id } } :
        { text: 'A small task can make progress feel easier. Add one yourself or create a checklist from an opportunity.', action: 'Add a task', open: 'task' },
    essays: !data.essay.length ?
      { text: 'If an application requires writing, start with a few ideas or a meaningful experience. You can return to it later.', action: 'Start a draft', open: 'essay' } :
      { text: 'Review the prompt and shape your draft in your own voice. Each application may ask something different.', action: 'Review a draft', edit: { type: 'essay', id: data.essay[0].id } },
    helper: { text: 'Copy one saved answer at a time, paste it only into a site you trust, and review it before submitting.' }
  };
  for (const [page, tip] of Object.entries(tips)) {
    document.getElementById(`coach-${page}`).innerHTML = `<span class="coach-avatar" aria-hidden="true">B</span><div><strong>Braelynn's tip</strong><p>${escapeHTML(tip.text)}</p>${tip.action ? coachAction(tip) : ''}</div>`;
  }
}

function populateProfileForm() {
  const form = document.getElementById('profile-form');
  form.reset();
  for (const [name, value] of Object.entries(data.profile)) {
    const input = form.elements.namedItem(name);
    if (input) input.value = value;
  }
}

function prepareWelcome() {
  const form = document.getElementById('welcome-form');
  form.elements.namedItem('planningFocus').value = data.planningFocus || '';
  for (const name of ['pathway', 'studyArea', 'scholarshipResidency']) {
    form.elements.namedItem(name).value = data.profile[name] || '';
  }
}

function renderHelper() {
  document.getElementById('helper-copy-status').textContent = '';
  const selected = data.scholarship.find(item => item.id === data.preparingScholarshipId);
  document.getElementById('helper-scholarship').innerHTML = selected ?
    `<div class="panel"><div class="eyebrow muted">PREPARING TO APPLY</div><h2 tabindex="-1" id="helper-scholarship-title">${escapeHTML(selected.name)}</h2>
      <p>Deadline: ${escapeHTML(displayDate(selected.deadline))}. Verify the provider, eligibility, and current dates before applying. Review and submit on the provider's site; this app does not submit for you.</p>
      ${scholarshipLinks(selected, true)}
      <div class="item-actions"><button type="button" data-checklist="scholarship" data-id="${escapeHTML(selected.id)}">Create checklist</button><button type="button" data-edit="scholarship" data-id="${escapeHTML(selected.id)}">Edit scholarship</button><a href="#opportunities">See saved opportunities ↗</a></div></div>` : '';
  const profileGroups = [
    { title: 'Contact details', fields: [
      ['firstName', 'First or given name'], ['middleName', 'Middle name'], ['lastName', 'Last or family name'],
      ['preferredName', 'Preferred name'], ['email', 'Email'], ['phone', 'Phone'],
      ['address1', 'Street address'], ['address2', 'Address line 2'], ['city', 'City or locality'],
      ['region', 'State, province, or region'], ['postalCode', 'ZIP or postal code'], ['country', 'Country']
    ] },
    { title: 'Education and application notes', fields: [
      ['pathway', 'Application pathway'], ['scholarshipResidency', 'Scholarship residency state'],
      ['schoolState', 'School state being considered'], ['studyArea', 'Intended field of study'],
      ['school', 'Current or most recent school'], ['graduation', 'Graduation or completion date'], ['gpa', 'GPA and scale'],
      ['education', 'Education history or transfer credits'], ['activities', 'Activities, work and service notes'],
      ['awards', 'Awards and achievements'], ['goals', 'Goals and interests'], ['materials', 'Materials to prepare']
    ] }
  ];
  let index = 0;
  function answer(label, value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    const id = `helper-answer-${index++}`;
    return `<div class="helper-answer"><label for="${id}">${escapeHTML(label)}</label><textarea id="${id}" readonly rows="2">${escapeHTML(value)}</textarea><button type="button" class="button secondary" data-copy-answer="${id}" aria-label="Copy ${escapeHTML(label)}">Copy</button></div>`;
  }
  const sections = profileGroups.map(group => {
    const answers = group.fields.map(([key, label]) => answer(label, data.profile[key])).join('');
    return answers ? `<section class="helper-section"><h2>${escapeHTML(group.title)}</h2>${answers}</section>` : '';
  });
  for (const activity of data.activity) {
    const answers = [
      ['Activity', activity.name], ['Organization', activity.organization], ['Role', activity.role],
      ['Start month', activity.start], ['End month', activity.end], ['Hours per week', activity.hours],
      ['Weeks per year', activity.weeks], ['Responsibilities and accomplishments', activity.notes]
    ].map(([label, value]) => answer(`${activity.name} — ${label}`, value)).join('');
    if (answers) sections.push(`<section class="helper-section"><h2>Activity: ${escapeHTML(activity.name)}</h2>${answers}</section>`);
  }
  for (const essay of data.essay) {
    const answers = [['Prompt', essay.prompt], ['Draft', essay.draft]]
      .map(([label, value]) => answer(`${essay.name} — ${label}`, value)).join('');
    if (answers) sections.push(`<section class="helper-section"><h2>Essay: ${escapeHTML(essay.name)}</h2>${answers}</section>`);
  }
  document.getElementById('helper-content').innerHTML = sections.some(Boolean) ? sections.join('') :
    empty('▣', 'Your saved answers will appear here.', 'Add and save details in your profile or essay drafts first.');
}

async function copyText(field, status, successMessage) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = successMessage;
      return;
    } catch (error) {
      console.error('Unable to copy text:', error);
    }
  }
  field.focus();
  field.select();
  status.textContent = 'Clipboard access was unavailable. The text is selected; press Ctrl+C (or Command+C on a Mac) to copy it.';
}

async function copyHelperAnswer(button) {
  const field = document.getElementById(button.dataset.copyAnswer);
  const status = document.getElementById('helper-copy-status');
  if (!field) {
    status.textContent = 'This answer is no longer available. Open the helper again and retry.';
    return;
  }
  await copyText(field, status, 'Copied. Paste into the application and review before submitting.');
}

document.getElementById('feedback-copy').addEventListener('click', async () => {
  const field = document.getElementById('feedback-text');
  const status = document.getElementById('feedback-status');
  if (!field.value.trim()) {
    status.textContent = 'Write some feedback before copying.';
    field.focus();
    return;
  }
  await copyText(field, status, 'Copied. Send it to the person who invited you to test.');
});

function showPage() {
  const requested = location.hash.slice(1);
  const sections = {
    find: 'find', colleges: 'find', scholarships: 'find',
    overview: 'plan', opportunities: 'plan', tasks: 'plan', profile: 'plan', feedback: 'feedback',
    helper: 'apply', essays: 'apply'
  };
  const page = Object.prototype.hasOwnProperty.call(sections, requested) ? requested : 'overview';
  const section = sections[page];
  document.querySelectorAll('.page').forEach(section => { section.hidden = section.id !== page; });
  document.querySelectorAll('[data-section-nav]').forEach(nav => { nav.hidden = nav.dataset.sectionNav !== section; });
  document.querySelectorAll('[data-section-link]').forEach(link => {
    const active = link.dataset.sectionLink === section;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  });
  document.querySelectorAll('[data-page]').forEach(link => {
    const active = link.dataset.page === page;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.getElementById('topbar-page').textContent = document.querySelector(`[data-page="${page}"]`).textContent.trim().toUpperCase();
}

function setupFilterSummaries() {
  const groups = [
    { summary: 'program-filter-summary', label: 'More filters & sorting', fields: [['program-distance', ''], ['program-control', ''], ['program-cost', ''], ['program-sort', 'distance']] },
    { summary: 'college-filter-summary', label: 'Search by location', fields: [['college-search-city', ''], ['college-search-state', ''], ['college-search-zip', '']] },
    { summary: 'discovery-filter-summary', label: 'More scholarship filters', fields: [['discovery-window', 'open-unknown'], ['discovery-residency', 'all'], ['discovery-freshness', 'all']] },
    { summary: 'opportunities-filter-summary', label: 'Filter directory results', fields: [['opportunities-query', ''], ['opportunities-window', 'open-unknown'], ['opportunities-residency', 'all'], ['opportunities-freshness', 'all']] }
  ];
  for (const group of groups) {
    const update = () => {
      const count = group.fields.filter(([id, initial]) => document.getElementById(id).value.trim() !== initial).length;
      document.getElementById(group.summary).textContent = `${group.label}${count ? ` (${count} changed)` : ''}`;
    };
    for (const [id] of group.fields) {
      const field = document.getElementById(id);
      field.addEventListener('input', update);
      field.addEventListener('change', update);
    }
    update();
  }
}

function openEditor(type, id) {
  const item = id ? data[type].find(entry => entry.id === id) : null;
  if (id && !item) { notify('This item could not be found.', true); return; }
  editing = { type, id: id || null };
  document.getElementById('dialog-eyebrow').textContent = id ? 'MAKE IT YOURS' : 'A LITTLE STEP FORWARD';
  document.getElementById('dialog-title').textContent = `${id ? 'Edit' : 'Add'} ${titles[type]}`;
  document.getElementById('form-fields').innerHTML = fields[type].map(field => {
    const value = item?.[field.name] || '';
    const common = `name="${field.name}" id="field-${field.name}" ${field.required ? 'required' : ''}`;
    let input;
    if (field.type === 'checkboxes') {
      const selected = Array.isArray(value) ? value : [];
      return `<fieldset class="check-options"><legend>${escapeHTML(field.label)}</legend><small>Check only what you have verified. Leave all unchecked if unknown.</small>${field.options.map(option => `<label><input type="checkbox" name="${field.name}" value="${escapeHTML(option)}" ${selected.includes(option) ? 'checked' : ''}>${escapeHTML(option)}</label>`).join('')}</fieldset>`;
    } else if (field.options) {
      input = `<select ${common}>${field.options.map(option => `<option ${value === option ? 'selected' : ''}>${escapeHTML(option)}</option>`).join('')}</select>`;
    } else if (field.type === 'textarea') {
      input = `<textarea ${common} class="${field.className || ''}" placeholder="${escapeHTML(field.placeholder || '')}">${escapeHTML(value)}</textarea>`;
    } else {
      const numberAttributes = field.type === 'number' ? `min="0" step="${field.step || '1'}" ${field.max !== undefined ? `max="${field.max}"` : ''}` : '';
      input = `<input ${common} type="${field.type || 'text'}" ${numberAttributes} value="${escapeHTML(value)}" placeholder="${escapeHTML(field.placeholder || '')}">`;
    }
    return `<label class="field" for="field-${field.name}"><span>${field.label}${field.required ? ' *' : ''}</span>${input}</label>`;
  }).join('');
  document.getElementById('editor').showModal();
}

document.addEventListener('click', async event => {
  const open = event.target.closest('[data-open]');
  const edit = event.target.closest('[data-edit]');
  const remove = event.target.closest('[data-delete]');
  const checklist = event.target.closest('[data-checklist]');
  const timeline = event.target.closest('[data-timeline-tasks]');
  const copy = event.target.closest('[data-copy-answer]');
  const choice = event.target.closest('[data-guide-choice]');
  const guidedCollege = event.target.closest('[data-guide-college]');
  const guideFocus = event.target.closest('[data-guide-focus]');
  const prepareScholarship = event.target.closest('[data-prepare-scholarship]');
  if (choice && await saveData({ ...data, guideGoal: choice.dataset.guideChoice, guideCollegeId: '' })) {
    render();
    const goal = choice.dataset.guideChoice;
    location.hash = goal === 'aid' ? '#scholarships' : '#colleges';
    const target = goal === 'program' ? 'program-query' : goal === 'school' ? 'college-search-name' : goal === 'plan' ? 'college-list' : 'aid-start';
    requestAnimationFrame(() => { showPage(); document.getElementById(target).scrollIntoView({ block: 'center' }); if (goal !== 'plan') document.getElementById(target).focus(); });
  }
  if (guidedCollege && await saveData({ ...data, guideGoal: 'plan', guideCollegeId: guidedCollege.dataset.guideCollege })) {
    render();
    location.hash = '#colleges';
    requestAnimationFrame(() => {
      showPage();
      const coach = document.getElementById('coach-colleges');
      coach.scrollIntoView({ block: 'center' });
      coach.querySelector('button, a')?.focus();
    });
    notify('Braelynn is helping you plan for this school.');
  }
  if (guideFocus) {
    location.hash = '#colleges';
    requestAnimationFrame(() => { showPage(); const field = document.getElementById(guideFocus.dataset.guideFocus); field.scrollIntoView({ block: 'center' }); field.focus(); });
  }
  if (prepareScholarship) {
    const item = data.scholarship.find(entry => entry.id === prepareScholarship.dataset.prepareScholarship);
    if (!item) { notify('This scholarship could not be found.', true); return; }
    if (await saveData({ ...data, preparingScholarshipId: item.id })) {
      render();
      location.hash = '#helper';
      requestAnimationFrame(() => { showPage(); document.getElementById('helper-scholarship-title').focus(); });
    }
  }
  if (open) openEditor(open.dataset.open);
  if (edit) openEditor(edit.dataset.edit, edit.dataset.id);
  if (checklist) createChecklist(checklist.dataset.checklist, checklist.dataset.id);
  if (timeline) createTimelineTasks(timeline.dataset.timelineTasks);
  if (copy) copyHelperAnswer(copy);
  if (remove) {
    const type = remove.dataset.delete;
    const item = data[type].find(entry => entry.id === remove.dataset.id);
    if (item && confirm(`Delete "${item.name}"? This cannot be undone.`)) {
      const next = { ...data, [type]: data[type].filter(entry => entry.id !== item.id) };
      if (type === 'college' && data.guideCollegeId === item.id) next.guideCollegeId = '';
      if (type === 'scholarship' && data.preparingScholarshipId === item.id) next.preparingScholarshipId = '';
      if (await saveData(next)) { render(); notify('Deleted.'); }
    }
  }
});

document.addEventListener('change', async event => {
  if (event.target.id === 'planning-focus') {
    const focus = event.target.value;
    if (await saveData({ ...data, planningFocus: focus, guideGoal: undefined, guideCollegeId: '' })) {
      render();
      document.getElementById('planning-focus').focus();
    } else event.target.value = data.planningFocus || '';
    return;
  }
  if (!event.target.matches('[data-toggle-task]')) return;
  const id = event.target.dataset.toggleTask;
  const next = { ...data, task: data.task.map(task => task.id === id ? { ...task, done: event.target.checked } : task) };
  if (await saveData(next)) render();
  else event.target.checked = !event.target.checked;
});

document.getElementById('editor-form').addEventListener('submit', async event => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const values = Object.fromEntries(formData.entries());
  if (['college', 'scholarship'].includes(editing.type)) values.pathways = formData.getAll('pathways');
  values.name = values.name.trim();
  if (!values.name) { document.getElementById('field-name').setCustomValidity('Please enter a name.'); document.getElementById('field-name').reportValidity(); return; }
  if (values.url && !safeURL(values.url)) { document.getElementById('field-url').setCustomValidity('Enter a link starting with http:// or https://.'); document.getElementById('field-url').reportValidity(); return; }
  if (values.applicationUrl && !safeURL(values.applicationUrl)) { document.getElementById('field-applicationUrl').setCustomValidity('Enter a link starting with http:// or https://.'); document.getElementById('field-applicationUrl').reportValidity(); return; }
  if (values.timelineSource && !safeURL(values.timelineSource)) { document.getElementById('field-timelineSource').setCustomValidity('Enter a link starting with http:// or https://.'); document.getElementById('field-timelineSource').reportValidity(); return; }
  if (editing.type === 'activity' && values.start && values.end && values.end < values.start) {
    document.getElementById('field-end').setCustomValidity('End month must be after or the same as the start month.');
    document.getElementById('field-end').reportValidity();
    return;
  }
  const { type, id } = editing;
  const previous = id ? data[type].find(item => item.id === id) : null;
  const item = { ...previous, ...values, id: id || `${Date.now()}-${Math.random().toString(36).slice(2)}` };
  let next = { ...data, [type]: id ? data[type].map(entry => entry.id === id ? item : entry) : [...data[type], item] };
  if (type === 'college' && !id) next = { ...next, ...guidedCollegeSelection(item) };
  if (['college', 'scholarship'].includes(type) && previous) {
    const updates = opportunityTaskUpdates(type, previous, item);
    if (updates.length && confirm(`Update these unfinished tasks to match the changed ${type === 'college' ? 'school dates' : 'scholarship deadline'}?\n\n${updates.map(({ task, date }) => `${task.name}: ${displayDate(task.deadline)} → ${displayDate(date)}`).join('\n')}\n\nTasks with separately changed due dates and completed tasks are left alone. Cancel saves the ${type} without changing tasks.`)) {
      const dates = new Map(updates.map(({ task, date }) => [task.id, date]));
      next.task = data.task.map(task => dates.has(task.id) ? { ...task, deadline: dates.get(task.id) } : task);
    }
  }
  if (await saveData(next)) {
    document.getElementById('editor').close();
    render();
    notify('Saved in this browser.');
  }
});
document.getElementById('editor-form').addEventListener('input', event => {
  event.target.setCustomValidity?.('');
  if (editing?.type === 'activity') document.getElementById('field-end').setCustomValidity('');
});
document.getElementById('profile-form').addEventListener('submit', async event => {
  event.preventDefault();
  const profile = Object.fromEntries(new FormData(event.currentTarget).entries());
  if (await saveData({ ...data, profile })) {
    render();
    notify('Profile saved in this browser.');
  }
});
document.getElementById('add-fafsa-tasks').addEventListener('click', async () => {
  const steps = [
    ['year', 'FAFSA: Choose the school year and check deadlines'],
    ['accounts', 'FAFSA: Set up your account and identify contributors'],
    ['documents', 'FAFSA: Gather required records privately'],
    ['schools', 'FAFSA: Check schools and program aid eligibility'],
    ['submit', 'FAFSA: Review, sign, submit, and follow up']
  ];
  const additions = steps.filter(([key]) => !data.task.some(task => task.sourceType === 'fafsa' && task.sourceStep === key))
    .map(([key, name]) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name, deadline: '', done: false,
      notes: 'Use the official FAFSA guide in My profile. Do not save sensitive details here.',
      sourceType: 'fafsa', sourceStep: key
    }));
  if (!additions.length) { notify('These FAFSA tasks already exist.'); return; }
  if (await saveData({ ...data, task: [...data.task, ...additions] })) {
    render();
    notify(`Added ${additions.length} FAFSA prep ${additions.length === 1 ? 'task' : 'tasks'}.`);
  }
});
document.getElementById('welcome-form').addEventListener('submit', async event => {
  event.preventDefault();
  const { planningFocus, ...details } = Object.fromEntries(new FormData(event.currentTarget).entries());
  const resetGuide = planningFocus !== (data.planningFocus || '') ? { guideGoal: undefined, guideCollegeId: '' } : {};
  if (await saveData({ ...data, ...resetGuide, planningFocus, profile: { ...data.profile, ...details }, onboardingComplete: true })) {
    for (const [name, value] of Object.entries(details)) document.getElementById('profile-form').elements.namedItem(name).value = value;
    document.getElementById('welcome-setup').hidden = true;
    render();
    window.dispatchEvent(new Event('next-chapter-profile-change'));
    notify('Your starting details were saved.');
  }
});
document.getElementById('skip-welcome').addEventListener('click', async () => {
  if (await saveData({ ...data, onboardingComplete: true })) {
    document.getElementById('welcome-setup').hidden = true;
    render();
  }
});
document.getElementById('clear-data').addEventListener('click', async () => {
  if (!confirm('Clear profile details, lists, tasks, activities, and drafts from this browser? This cannot be undone. Documents in the student hub are not removed; delete them separately. Close other Next Chapter tabs first. Backups and other devices will not be changed.')) return;
  if (await saveData({ ...emptyData(), onboardingComplete: false })) {
    populateProfileForm();
    prepareWelcome();
    document.getElementById('welcome-setup').hidden = false;
    render();
    window.dispatchEvent(new Event('next-chapter-profile-change'));
    notify('Saved work cleared from this browser.');
  }
});
document.getElementById('lock-planning').addEventListener('click', () => {
  if (savingPlanning) { notify('Wait for the current save to finish before locking.', true); return; }
  if (confirm('Lock this browser? The app will reload, discarding unsaved changes and locking documents too.')) location.reload();
});
document.getElementById('close-dialog').addEventListener('click', () => document.getElementById('editor').close());
document.getElementById('cancel-dialog').addEventListener('click', () => document.getElementById('editor').close());
window.addEventListener('hashchange', showPage);
document.getElementById('today-label').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
window.addEventListener('storage', event => {
  if (!planningKey) return;
  if (document.body.classList.contains('storage-unavailable')) return;
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  try {
    if (localStorage.getItem(STORAGE_KEY) !== savedSnapshot) reportStorageConflict();
  } catch (error) {
    console.error('Unable to check saved data:', error);
    document.body.classList.add('storage-unavailable');
    const warning = document.getElementById('storage-warning');
    warning.hidden = false;
    warning.textContent = 'Your saved data could not be checked. Changes are disabled to protect it. Check your browser storage settings.';
    const editorWarning = document.getElementById('editor-storage-warning');
    editorWarning.textContent = warning.textContent;
    editorWarning.hidden = false;
    notify('Could not check saved data. Changes are disabled.', true);
  }
});
setupFilterSummaries();
populateProfileForm();
prepareWelcome();
render();
showPage();

const planningDialog = document.getElementById('planning-unlock');
const planningForm = document.getElementById('planning-unlock-form');
const planningStatus = document.getElementById('planning-status');
let planningExisting = null;
let planningIsEncrypted = false;
try {
  if (!window.isSecureContext || !window.crypto?.subtle) throw new Error('Encrypted storage needs a secure browser context. Open this app on localhost or HTTPS.');
  planningExisting = localStorage.getItem(STORAGE_KEY);
  savedSnapshot = planningExisting;
  planningIsEncrypted = planningExisting !== null && JSON.parse(planningExisting)?.format === 'next-chapter-encrypted-planning';
  document.getElementById('planning-confirm-wrap').hidden = planningIsEncrypted;
  document.getElementById('planning-confirm').required = !planningIsEncrypted;
  document.getElementById('planning-unlock-title').textContent = planningIsEncrypted ? 'Unlock your planning information.' : 'Protect your planning information.';
  document.getElementById('planning-unlock-description').textContent = planningIsEncrypted ?
    'Enter the planning passphrase you created on this browser.' :
    planningExisting ? 'Your existing planning data is currently unencrypted. Close other Next Chapter tabs, then create a passphrase to encrypt it. Existing backups and other copies will not change.' :
      'Create a passphrase to encrypt planning information saved in this browser.';
} catch (error) {
  console.error('Unable to prepare planning storage:', error);
  planningStatus.textContent = error.message || 'Planning storage could not be opened.';
  document.getElementById('planning-unlock-button').disabled = true;
}
planningDialog.addEventListener('cancel', event => event.preventDefault());
planningDialog.showModal();
planningForm.addEventListener('submit', async event => {
  event.preventDefault();
  const passphrase = document.getElementById('planning-passphrase').value;
  const confirmation = document.getElementById('planning-confirm').value;
  if (!planningIsEncrypted && passphrase !== confirmation) {
    planningStatus.textContent = 'The passphrases do not match.';
    return;
  }
  const button = document.getElementById('planning-unlock-button');
  button.disabled = true;
  planningStatus.textContent = 'Working...';
  try {
    let result;
    let contents;
    if (planningIsEncrypted) {
      result = await planningCrypto.open(JSON.parse(planningExisting), passphrase);
      contents = normalizePlanningData(result.contents);
    } else {
      contents = planningExisting ? normalizePlanningData(JSON.parse(planningExisting)) : { ...emptyData(), onboardingComplete: false };
      result = await planningCrypto.create(passphrase, contents);
      const verified = await planningCrypto.open(result.record, passphrase);
      if (JSON.stringify(verified.contents) !== JSON.stringify(contents)) throw new Error('Could not verify encrypted planning data. Existing data was not changed.');
    }
    if (localStorage.getItem(STORAGE_KEY) !== planningExisting) throw new Error('Saved work changed in another tab. Close other tabs and reload before continuing.');
    if (!planningIsEncrypted) {
      savedSnapshot = JSON.stringify(result.record);
      localStorage.setItem(STORAGE_KEY, savedSnapshot);
    }
    planningKey = result.key;
    planningSalt = result.salt;
    data = contents;
    hasSavedData = Boolean(planningExisting);
    document.getElementById('planning-passphrase').value = '';
    document.getElementById('planning-confirm').value = '';
    populateProfileForm();
    prepareWelcome();
    document.getElementById('welcome-setup').hidden = hasSavedData && data.onboardingComplete !== false;
    render();
    window.dispatchEvent(new Event('next-chapter-data-change'));
    window.dispatchEvent(new Event('next-chapter-profile-change'));
    planningDialog.close();
  } catch (error) {
    console.error('Unable to unlock planning data:', error);
    planningStatus.textContent = error.message || 'Could not unlock planning data.';
  } finally {
    button.disabled = false;
  }
});
