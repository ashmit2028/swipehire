// data.js: fixed information the whole app uses (labels, colours, icons, menus).

// Application stages, in order, with how each one is shown.
const STATUS = {
  applied:     { label: 'Applied',     tone: 'neutral' },
  shortlisted: { label: 'Shortlisted', tone: 'save' },
  oa:          { label: 'Online test', tone: 'violet' },
  interview:   { label: 'Interview',   tone: 'super' },
  offer:       { label: 'Offer',       tone: 'apply' },
  rejected:    { label: 'Rejected',    tone: 'skip' },
  withdrawn:   { label: 'Withdrawn',   tone: 'neutral' },
};
const STAGES = ['applied', 'shortlisted', 'oa', 'interview', 'offer'];

const JOB_TYPES = { job: 'Full-time', internship: 'Internship', gig: 'Campus gig' };

const SKILL_SUGGESTIONS = [
  'Python', 'Java', 'C++', 'JavaScript', 'React', 'Node.js', 'SQL', 'DSA', 'AWS', 'Git', 'Machine Learning', 'Pandas',
  'Excel', 'Power BI', 'Figma', 'Product Management', 'Communication', 'Marketing', 'Canva', 'AutoCAD', 'SolidWorks',
  'MATLAB', 'Embedded C', 'IoT', 'Spring Boot', 'MongoDB', 'CSS', 'System Design', 'Probability', 'Research', 'Operations',
];

// Menu for each role. "key" is the page name used in the address (#discover).
const NAV = {
  student: [
    { key: 'discover', label: 'Discover', icon: 'cards' },
    { key: 'tracker', label: 'Tracker', icon: 'columns' },
    { key: 'offers', label: 'Offers', icon: 'award' },
    { key: 'chat', label: 'Chats', icon: 'chat' },
    { key: 'community', label: 'Community', icon: 'users' },
    { key: 'career', label: 'Career help', icon: 'sparkle', desktopOnly: true },
    { key: 'saved', label: 'Saved', icon: 'bookmark', desktopOnly: true },
    { key: 'profile', label: 'Profile', icon: 'user', desktopOnly: true },
  ],
  recruiter: [
    { key: 'candidates', label: 'Candidates', icon: 'cards' },
    { key: 'pipeline', label: 'Pipeline', icon: 'columns' },
    { key: 'chat', label: 'Chats', icon: 'chat' },
    { key: 'jobs', label: 'Drives', icon: 'briefcase' },
  ],
  admin: [
    { key: 'dashboard', label: 'Overview', icon: 'chart' },
    { key: 'drives', label: 'Drives', icon: 'briefcase' },
    { key: 'verifications', label: 'Verify CGPA', icon: 'badge' },
    { key: 'shortlists', label: 'Shortlists', icon: 'list' },
    { key: 'recruiters', label: 'Recruiters', icon: 'shield' },
    { key: 'policies', label: 'Policies', icon: 'settings', desktopOnly: true },
    { key: 'activity', label: 'Activity and email', icon: 'history', desktopOnly: true },
  ],
  senior: [
    { key: 'requests', label: 'Referral requests', icon: 'inbox' },
    { key: 'vault', label: 'Interview vault', icon: 'book' },
    { key: 'profile', label: 'Profile', icon: 'user' },
  ],
};

const ROLE_LABEL = { student: 'Student', recruiter: 'Recruiter', admin: 'Placement cell', senior: 'Senior' };

// Demo accounts shown on the login page (password: demo1234)
const DEMO_ACCOUNTS = [
  { email: 'riya.sharma@thapar.edu', name: 'Riya Sharma', note: 'Student · COE, CGPA 8.6 · has 2 offers', color: '#7b1c2b' },
  { email: 'kabir.singh@thapar.edu', name: 'Kabir Singh', note: 'Student · ME, CGPA 6.7 · many drives hidden', color: '#2d6a4f' },
  { email: 'priya@zestly.in', name: 'Priya Nair', note: 'Recruiter at Zestly · blind review queue', color: '#c2412d' },
  { email: 'placement@thapar.edu', name: 'Placement Cell', note: 'Admin · drives, rules, shortlists', color: '#17171c' },
  { email: 'aditya.jain@thapar.edu', name: 'Aditya Jain', note: 'Senior · answers referral requests', color: '#2f5d8a' },
];

// Line icons (24×24, drawn with strokes)
const ICON_PATHS = {
  cards: '<rect x="4" y="6" width="12" height="15" rx="2"/><path d="M8 3h10a2 2 0 0 1 2 2v13"/>',
  columns: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-3 5 3-1.5-8"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  inbox: '<path d="M3 13h5l1 3h6l1-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/>',
  book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="m5 12 5 5L20 7"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
  reply: '<path d="M4 5h16v11H9l-5 4z"/><path d="m9 10 2 2 4-4"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.9 9.9 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.8 3.4M6.6 6.6C4.3 8.1 3 12 3 12s4 6 9 6a9 9 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  rocket: '<path d="M5 15c-1 1-1.5 4-1.5 4.5S6.5 19 8 18"/><path d="M9 15 6 12c1-3 5-9 13-9 0 8-6 12-9 13z"/><circle cx="14.5" cy="9.5" r="1.5"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  trend: '<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>',
  badge: '<path d="M12 3l2.4 1.8 3-.2.9 2.9 2.4 1.8-1 2.8 1 2.8-2.4 1.8-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.4-1.8 1-2.8-1-2.8 2.4-1.8.9-2.9 3 .2z"/><path d="m9 12 2 2 4-4"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  wand: '<path d="m4 20 11-11M14 4v2M18 8h2M17 3l1 1M19 5l1-1M12 6l1-1"/><path d="m13 8 3 3"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l2 2M15 8l2 2"/>',
};

function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}
