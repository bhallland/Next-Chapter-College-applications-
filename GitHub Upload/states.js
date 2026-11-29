'use strict';

const stateAgencies = [
  ['AL', 'Alabama', 'Alabama Commission on Higher Education', 'https://ache.edu/'],
  ['AK', 'Alaska', 'Alaska Commission on Postsecondary Education', 'https://acpe.alaska.gov/'],
  ['AZ', 'Arizona', 'Arizona Commission for Postsecondary Education', 'https://highered.az.gov/'],
  ['AR', 'Arkansas', 'Arkansas Division of Higher Education', 'https://sams.adhe.edu/'],
  ['CA', 'California', 'California Student Aid Commission', 'https://www.csac.ca.gov/'],
  ['CO', 'Colorado', 'Colorado Department of Higher Education', 'https://highered.colorado.gov/'],
  ['CT', 'Connecticut', 'Connecticut Office of Higher Education', 'https://www.ohe.ct.gov/'],
  ['DE', 'Delaware', 'Delaware Department of Education', 'https://education.delaware.gov/'],
  ['DC', 'District of Columbia', 'Office of the State Superintendent of Education', 'https://osse.dc.gov/'],
  ['FL', 'Florida', 'Florida Office of Student Financial Assistance', 'https://www.floridastudentfinancialaidsg.org/'],
  ['GA', 'Georgia', 'Georgia Student Finance Commission', 'https://gsfc.georgia.gov/'],
  ['HI', 'Hawaii', 'University of Hawaii System', 'https://www.hawaii.edu/'],
  ['ID', 'Idaho', 'Idaho State Board of Education', 'https://boardofed.idaho.gov/'],
  ['IL', 'Illinois', 'Illinois Student Assistance Commission', 'https://www.isac.org/'],
  ['IN', 'Indiana', 'Indiana Commission for Higher Education', 'https://www.in.gov/che/'],
  ['IA', 'Iowa', 'Iowa Department of Education', 'https://educate.iowa.gov/higher-ed/financial-aid'],
  ['KS', 'Kansas', 'Kansas Board of Regents', 'https://www.kansasregents.org/'],
  ['KY', 'Kentucky', 'Kentucky Higher Education Assistance Authority', 'https://www.kheaa.com/'],
  ['LA', 'Louisiana', 'Louisiana Office of Student Financial Assistance', 'https://mylosfa.la.gov/'],
  ['ME', 'Maine', 'Finance Authority of Maine', 'https://www.famemaine.com/'],
  ['MD', 'Maryland', 'Maryland Higher Education Commission', 'https://mhec.maryland.gov/'],
  ['MA', 'Massachusetts', 'Massachusetts Office of Student Financial Assistance', 'https://www.mass.edu/osfa/'],
  ['MI', 'Michigan', 'Michigan Student Aid', 'https://www.michigan.gov/mistudentaid/'],
  ['MN', 'Minnesota', 'Minnesota Office of Higher Education', 'https://www.ohe.state.mn.us/'],
  ['MS', 'Mississippi', 'Mississippi Office of Student Financial Aid', 'https://www.msfinancialaid.org/'],
  ['MO', 'Missouri', 'Missouri Department of Higher Education and Workforce Development', 'https://dhewd.mo.gov/'],
  ['MT', 'Montana', 'Montana University System', 'https://mus.edu/'],
  ['NE', 'Nebraska', 'Coordinating Commission for Postsecondary Education', 'https://ccpe.nebraska.gov/'],
  ['NV', 'Nevada', 'Nevada System of Higher Education', 'https://nshe.nevada.edu/'],
  ['NH', 'New Hampshire', 'New Hampshire Department of Education', 'https://www.education.nh.gov/'],
  ['NJ', 'New Jersey', 'Higher Education Student Assistance Authority', 'https://www.hesaa.org/'],
  ['NM', 'New Mexico', 'New Mexico Higher Education Department', 'https://hed.nm.gov/'],
  ['NY', 'New York', 'New York State Higher Education Services Corporation', 'https://www.hesc.ny.gov/'],
  ['NC', 'North Carolina', 'North Carolina State Education Assistance Authority', 'https://www.ncseaa.edu/'],
  ['ND', 'North Dakota', 'North Dakota University System', 'https://ndus.edu/'],
  ['OH', 'Ohio', 'Ohio Department of Higher Education', 'https://highered.ohio.gov/wps/portal/gov/odhe/students/pay-for-college/ohio-grants-scholarships'],
  ['OK', 'Oklahoma', 'Oklahoma State Regents for Higher Education', 'https://www.okhighered.org/'],
  ['OR', 'Oregon', 'Oregon Student Aid', 'https://oregonstudentaid.gov/'],
  ['PA', 'Pennsylvania', 'Pennsylvania Higher Education Assistance Agency', 'https://www.pheaa.org/'],
  ['RI', 'Rhode Island', 'Rhode Island Office of the Postsecondary Commissioner', 'https://riopc.edu/'],
  ['SC', 'South Carolina', 'South Carolina Commission on Higher Education', 'https://www.che.sc.gov/'],
  ['SD', 'South Dakota', 'South Dakota Board of Regents', 'https://www.sdbor.edu/'],
  ['TN', 'Tennessee', 'Tennessee Higher Education Commission', 'https://www.tn.gov/thec/'],
  ['TX', 'Texas', 'Texas Higher Education Coordinating Board', 'https://www.highered.texas.gov/'],
  ['UT', 'Utah', 'Utah System of Higher Education', 'https://ushe.edu/'],
  ['VT', 'Vermont', 'Vermont Student Assistance Corporation', 'https://www.vsac.org/'],
  ['VA', 'Virginia', 'State Council of Higher Education for Virginia', 'https://www.schev.edu/'],
  ['WA', 'Washington', 'Washington Student Achievement Council', 'https://wsac.wa.gov/'],
  ['WV', 'West Virginia', 'West Virginia Higher Education Policy Commission', 'https://www.wvhepc.edu/'],
  ['WI', 'Wisconsin', 'Higher Educational Aids Board', 'https://heab.wisconsin.gov/'],
  ['WY', 'Wyoming', 'University of Wyoming', 'https://www.uwyo.edu/']
];

const stateSelect = document.getElementById('state-select');
stateSelect.insertAdjacentHTML('beforeend', stateAgencies.map(([code, name]) =>
  `<option value="${escapeHTML(code)}">${escapeHTML(name)}</option>`).join(''));

function renderStateResource() {
  const selected = stateAgencies.find(([code]) => code === stateSelect.value);
  const resource = document.getElementById('state-resource');
  document.getElementById('texas-resources').hidden = stateSelect.value !== 'TX';
  if (!selected) {
    resource.innerHTML = '<p>Choose a state to find its aid agency. You can explore your residency state and school state separately.</p>';
    return;
  }
  const [, name, agency, url] = selected;
  resource.innerHTML = `<p><strong>${escapeHTML(name)}:</strong> Explore scholarships, grants, eligibility rules, and application instructions through ${escapeHTML(agency)}. Programs and application windows vary; confirm details with the agency and your school.</p>
    <a class="button primary" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Visit state aid resource ↗</a>`;
}

function useProfileState() {
  const residency = (data.profile.scholarshipResidency || '').trim().toUpperCase();
  if (stateAgencies.some(([code]) => code === residency)) stateSelect.value = residency;
  renderStateResource();
}

stateSelect.addEventListener('change', renderStateResource);
document.getElementById('profile-form').addEventListener('submit', useProfileState);
window.addEventListener('next-chapter-profile-change', () => {
  stateSelect.value = '';
  useProfileState();
});
useProfileState();
