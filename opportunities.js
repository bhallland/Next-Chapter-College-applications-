'use strict';

function snapshotStatus(saved) {
  if (!saved.directoryId) return '';
  if (!directory) return '<p class="snapshot-status">Saved directory snapshot. Load scholarship results to check its latest listing.</p>';
  const current = directory.find(item => item.id === saved.directoryId);
  if (!current) return '<p class="snapshot-status">This saved scholarship was not found in the loaded directory. Verify it with the provider.</p>';
  const labels = { open: 'open', rolling: 'rolling', closed: 'closed or past its listed deadline', upcoming: 'upcoming', unknown: 'unconfirmed' };
  const deadline = typeof current.deadline?.date === 'string' ? current.deadline.date : '';
  const changed = deadline !== (saved.deadline || '');
  const deadlineNote = changed ?
    `The listed deadline is now ${escapeHTML(deadline ? displayDate(deadline) : 'unconfirmed')}; your saved deadline has not changed.` :
    deadline ? 'The listed deadline matches your saved snapshot.' : 'No deadline is confirmed in the listing or saved snapshot.';
  const currentUrl = safeDirectoryURL(current.provenance?.source_url) || safeDirectoryURL(current.links?.info_url) || safeDirectoryURL(current.links?.apply_url);
  const verification = directoryVerification(current);
  const verificationNote = verification.status === 'older' ? 'The directory’s source verification is over 365 days old.' :
    verification.status === 'unknown' ? 'The directory’s source verification date is unknown.' :
      'The directory reports source verification within 365 days.';
  return `<div class="snapshot-status"><strong>Directory check:</strong> Window reported ${labels[directoryAvailability(current)]}.
    ${deadlineNote} ${verificationNote}
    Verify all details with the provider.
    ${currentUrl ? `<a href="${escapeHTML(currentUrl)}" target="_blank" rel="noopener noreferrer">Check current source ↗</a>` : ''}
  </div>`;
}

function renderOpportunities() {
  const saved = [
    ...data.college.map(item => ({ item, type: 'college' })),
    ...data.scholarship.map(item => ({ item, type: 'scholarship' }))
  ].sort((a, b) => (a.item.deadline || '9999').localeCompare(b.item.deadline || '9999'));
  const cards = saved.map(({ item, type }) => {
    const url = safeURL(item.url);
    return `<article class="item-card"><div class="eyebrow muted">SAVED ${type.toUpperCase()}</div><h3>${escapeHTML(item.name)}</h3>
      <div class="meta">${badge(item.status)}</div><p><strong>Deadline:</strong> ${escapeHTML(displayDate(item.deadline))}</p>
      ${type === 'scholarship' ? snapshotStatus(item) : ''}
      ${type === 'college' ? collegeTimeline(item) : ''}
      ${fitNotes(type, item)}
      ${type === 'scholarship' ? scholarshipLinks(item, true) : url ? `<a class="button primary apply-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Visit school link ↗</a>` : '<p>No school link saved. Edit this item to add one.</p>'}
      ${actions(type, item)}</article>`;
  });
  if (directory) {
    const query = document.getElementById('opportunities-query').value.trim().toLowerCase();
    const windowFilter = document.getElementById('opportunities-window').value;
    const residencyFilter = document.getElementById('opportunities-residency').value;
    const freshnessFilter = document.getElementById('opportunities-freshness').value;
    const residence = (data.profile.scholarshipResidency || '').trim().toUpperCase();
    const needsResidency = residencyFilter === 'profile' && !US_REGIONS.has(residence);
    const results = directory.filter(item =>
      !needsResidency && directoryMatchesWindow(item, windowFilter) &&
      (residencyFilter === 'all' || directoryMatchesResidency(item, residence)) &&
      (freshnessFilter === 'all' || directoryVerification(item).status === 'recent') &&
      directoryMatchesQuery(item, query) &&
      !data.scholarship.some(savedItem => savedItem.directoryId === item.id)
    ).map(item => ({ item, fit: directoryFit(item) }))
      .sort((a, b) => b.fit.matches - a.fit.matches || a.item.name.localeCompare(b.item.name));
    cards.push(...results.map(({ item, fit }) => directoryCard(item, fit)));
    document.getElementById('opportunities-status').textContent =
      needsResidency ? `${saved.length} saved. Add a valid scholarship residency state in your profile to filter directory results.` :
      `${saved.length} saved and ${results.length} matching directory results. ${residencyFilter === 'profile' ? 'Includes national and unconfirmed residency listings. ' : ''}${freshnessFilter === 'recent' ? 'Older or unknown verification dates are excluded from directory results. ' : ''}Directory results are sorted by matching signals, not eligibility. ${directoryLoadNote()} Verify availability and requirements.`;
    if (!needsResidency && !results.length) cards.push(empty('✧', 'No directory results match these filters.', 'Try another keyword or adjust the optional filters.'));
  } else {
    document.getElementById('opportunities-status').textContent = saved.length ?
      `${saved.length} saved opportunities. Load scholarship results to see more.` :
      'No saved opportunities yet. Add a college or load scholarship results.';
  }
  document.getElementById('opportunities-list').innerHTML = cards.join('');
}

document.getElementById('load-opportunities').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  document.getElementById('opportunities-status').textContent = 'Loading scholarship results...';
  await loadDirectory();
  button.disabled = false;
  if (directory) button.textContent = 'Refresh scholarship results ↗';
  if (!directory) document.getElementById('opportunities-status').textContent =
    'Could not load scholarship results. Check your connection or browse the other scholarship resources.';
});
window.addEventListener('next-chapter-data-change', renderOpportunities);
window.addEventListener('next-chapter-directory-change', renderOpportunities);
document.getElementById('opportunities-query').addEventListener('input', renderOpportunities);
document.getElementById('opportunities-window').addEventListener('change', renderOpportunities);
document.getElementById('opportunities-residency').addEventListener('change', renderOpportunities);
document.getElementById('opportunities-freshness').addEventListener('change', renderOpportunities);
renderOpportunities();
