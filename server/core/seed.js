// Demo data so the app can be shown straight away. All companies and people are fictional.
// Every demo account uses the password: demo1234
const bcrypt = require('bcryptjs');
const { coverLetter } = require('./logic');

const DEMO_PASSWORD = 'demo1234';

// A simple marksheet picture (SVG) so the verification screen has something to show.
function marksheetSvg(name, roll, branch, cgpa) {
  const rows = [['UCS503 Software Engineering', 'A'], ['UCS510 Computer Architecture', 'B+'], ['UCS520 Machine Learning', 'A-'], ['UHU005 Finance', 'A']];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="620" height="420" viewBox="0 0 620 420" font-family="Georgia, serif">
<rect width="620" height="420" fill="#fbfaf6" stroke="#7b1c2b" stroke-width="6"/>
<text x="310" y="52" text-anchor="middle" font-size="22" fill="#7b1c2b" font-weight="bold">Thapar Institute of Engineering &amp; Technology</text>
<text x="310" y="80" text-anchor="middle" font-size="15" fill="#333">Grade card, semester 5 (sample for the demo)</text>
<text x="40" y="122" font-size="15" fill="#111">Name: ${name}</text><text x="380" y="122" font-size="15" fill="#111">Roll no: ${roll}</text>
<text x="40" y="148" font-size="15" fill="#111">Programme: B.E. ${branch}</text>
${rows.map((r, i) => `<text x="60" y="${196 + i * 32}" font-size="15" fill="#222">${r[0]}</text><text x="520" y="${196 + i * 32}" font-size="15" fill="#222">${r[1]}</text>`).join('')}
<line x1="40" y1="330" x2="580" y2="330" stroke="#999"/>
<text x="40" y="362" font-size="17" fill="#111" font-weight="bold">CGPA: ${cgpa.toFixed(2)}     Active backlogs: 0</text>
<text x="580" y="398" text-anchor="end" font-size="12" fill="#777">Controller of Examinations</text></svg>`;
}

function toBase64(text) {
  if (typeof Buffer !== 'undefined') return Buffer.from(text, 'utf8').toString('base64');
  return btoa(unescape(encodeURIComponent(text)));
}

async function seed(db, now = new Date()) {
  if ((await db.get('SELECT COUNT(*) AS n FROM users')).n > 0) return false;
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const t = (hours) => new Date(now.getTime() + hours * 3600000).toISOString();
  const J = (v) => JSON.stringify(v);

  await db.tx(async (db) => {
    // ----- companies -----
    const company = {};
    for (const [name, type, about, color] of [
      ['Kestrel Cloud', 'company', 'Cloud infrastructure for Indian startups. 1,200 people, offices in Bengaluru and Pune.', '#2F5D8A'],
      ['Zestly', 'company', 'Food-tech app serving 40 cities. Fast-moving frontend and ops teams.', '#C2412D'],
      ['Ledgerline Consulting', 'company', 'Strategy and analytics consulting for retail and fintech clients.', '#3E7C59'],
      ['Paywave', 'company', 'UPI-first payments platform for small merchants.', '#6B4FA0'],
      ['Northwind Analytics', 'company', 'Data science studio building forecasting models for supply chains.', '#B7791F'],
      ['Quantix Capital', 'company', 'Quantitative trading firm with a research desk in Mumbai.', '#1F6F78'],
      ['TIET Venture Lab', 'campus', 'The campus incubator. Student startups post short projects here.', '#7B1C2B'],
      ['Applied ML Lab, CSED', 'campus', 'Faculty research lab in the Computer Science department.', '#4A5568'],
      ['Thapar Robotics Society', 'campus', 'Student society building combat and rover robots.', '#2D6A4F'],
    ]) {
      company[name] = (await db.run('INSERT INTO companies (name, type, about, color) VALUES (?, ?, ?, ?)', [name, type, about, color])).id;
    }

    // ----- users -----
    const user = {};
    const addUser = async (key, name, email, role, companyName = null, approved = 1, createdHoursAgo = 900) => {
      user[key] = (await db.run('INSERT INTO users (name, email, password_hash, role, company_id, approved, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [name, email, hash, role, companyName ? company[companyName] : null, approved, t(-createdHoursAgo)])).id;
      return user[key];
    };
    await addUser('admin', 'Placement Cell', 'placement@thapar.edu', 'admin');
    await addUser('priya', 'Priya Nair', 'priya@zestly.in', 'recruiter', 'Zestly');
    await addUser('rahul', 'Rahul Menon', 'rahul@kestrelcloud.com', 'recruiter', 'Kestrel Cloud');
    await addUser('neha', 'Neha Kapoor', 'neha@ledgerline.com', 'recruiter', 'Ledgerline Consulting');
    await addUser('karan', 'Karan Shah', 'karan@northwind.ai', 'recruiter', 'Northwind Analytics');
    await addUser('meera', 'Meera Iyer', 'meera@quantix.com', 'recruiter', 'Quantix Capital');
    await addUser('vikram', 'Vikram Batra', 'vikram@paywave.in', 'recruiter', 'Paywave', 0, 20);

    const profile = async (key, p) => await db.run(`INSERT INTO student_profiles (user_id, roll_no, branch, batch, cgpa, backlogs, skills, projects, resume_text, bio, interned_at, verification_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [user[key], p.roll || null, p.branch, p.batch, p.cgpa, p.backlogs || 0, J(p.skills),
      p.projects || '', p.resume || '', p.bio || '', J((p.interned || []).map((c) => company[c])), p.verification || 'verified']);

    const students = [
      ['riya', 'Riya Sharma', { roll: '102403012', branch: 'COE', batch: 2027, cgpa: 8.6, skills: ['React', 'JavaScript', 'Node.js', 'SQL', 'Python', 'Git', 'Excel'],
        projects: 'a campus food-ordering app used by 300+ students in its first month\nan expense splitter for hostel rooms with React and Firebase',
        bio: 'Full-stack builder. Loves clean UIs and fast APIs.',
        resume: `Riya Sharma | riya.sharma@thapar.edu | +91 98765 43210 | github.com/riyasharma
EDUCATION
B.E. Computer Engineering, Thapar Institute of Engineering & Technology, 2023-2027, CGPA 8.6
PROJECTS
Campus Eats: Built a food-ordering web app in React and Node.js used by 300+ students; reduced canteen queue time by 35%.
SplitRoom: Designed an expense splitter for hostel rooms; 120 weekly active users.
EXPERIENCE
Web Development Intern, local startup (Summer 2025): Developed 6 dashboard screens and improved page load time by 40%.
SKILLS
React, JavaScript, Node.js, SQL, Python, Git, Excel
ACHIEVEMENTS
Led a team of 4 to the finals of the Thapar hackathon; organised a 200-person coding workshop.` }],
      ['kabir', 'Kabir Singh', { roll: '102408044', branch: 'ME', batch: 2027, cgpa: 6.7, backlogs: 1, skills: ['AutoCAD', 'SolidWorks', 'Python', 'Excel'],
        projects: 'a go-kart chassis designed in SolidWorks for the SAE event', bio: 'Mechanical engineer who codes a little.',
        resume: 'Kabir Singh\nEducation: B.E. Mechanical Engineering, TIET\nProjects: Go-kart chassis design\nSkills: AutoCAD, SolidWorks' }],
      ['ananya', 'Ananya Gupta', { branch: 'COE', batch: 2027, cgpa: 9.1, skills: ['Java', 'DSA', 'Spring Boot', 'SQL', 'AWS', 'C++'],
        projects: 'a distributed key-value store in Java', bio: 'Competitive programmer, 5-star on CodeChef.' }],
      ['ishaan', 'Ishaan Mehta', { branch: 'ECE', batch: 2027, cgpa: 7.8, skills: ['Embedded C', 'Python', 'MATLAB', 'IoT', 'Machine Learning'],
        projects: 'a smart energy meter with ESP32', bio: 'Hardware + data. Looking for a hackathon team.' }],
      ['meher', 'Meher Kaur', { branch: 'CSE', batch: 2027, cgpa: 8.2, skills: ['Python', 'Machine Learning', 'Pandas', 'SQL', 'Figma'],
        projects: 'a crop-disease classifier with 92% accuracy', bio: 'ML + design. I make models people can actually use.' }],
      ['dev', 'Dev Arora', { branch: 'ENC', batch: 2027, cgpa: 7.2, skills: ['C++', 'DSA', 'React', 'Git', 'JavaScript'],
        projects: 'a real-time multiplayer quiz game', bio: 'Frontend and game dev.' }],
      ['sana', 'Sana Khan', { branch: 'COE', batch: 2027, cgpa: 8.9, skills: ['Product Management', 'SQL', 'Excel', 'Figma', 'Python', 'Communication'],
        projects: 'a product teardown series read by 2,000 students', bio: 'Product-minded engineer.' }],
      ['tanvi', 'Tanvi Bansal', { branch: 'EE', batch: 2028, cgpa: 8.4, verification: 'pending', skills: ['Power BI', 'Excel', 'Python', 'Marketing', 'Canva'],
        projects: 'a dashboard tracking hostel electricity use', bio: 'Data storyteller, runs the E-Cell Instagram.' }],
      ['nikhil', 'Nikhil Rana', { branch: 'CSE', batch: 2027, cgpa: 9.0, skills: ['C++', 'DSA', 'Probability', 'Python'],
        projects: 'a backtesting engine for options strategies', bio: 'Maths nerd. ICPC regionalist.' }],
      ['rohan', 'Rohan Verma', { branch: 'CSE', batch: 2027, cgpa: 6.9, skills: ['JavaScript', 'React', 'Node.js', 'MongoDB', 'CSS', 'Git'],
        projects: 'a Chrome extension that summarises lecture slides', bio: 'Ship fast, learn faster.' }],
    ];
    for (const [key, name, p] of students) {
      await addUser(key, name, `${key === 'riya' ? 'riya.sharma' : key === 'kabir' ? 'kabir.singh' : key}@thapar.edu`, 'student');
      await profile(key, p);
    }

    const seniors = [
      ['aditya', 'Aditya Jain', 'aditya.jain@thapar.edu', { branch: 'COE', batch: 2026, cgpa: 8.8, skills: ['Java', 'AWS', 'DSA'], interned: ['Kestrel Cloud', 'Quantix Capital'],
        bio: 'SDE intern at Kestrel Cloud (2025). Happy to review resumes.' }],
      ['nidhi', 'Nidhi Rao', 'nidhi.rao@thapar.edu', { branch: 'CSE', batch: 2026, cgpa: 8.4, skills: ['SQL', 'Excel', 'Python'], interned: ['Ledgerline Consulting', 'Northwind Analytics'],
        bio: 'Analyst intern at Ledgerline. Ask me about case interviews.' }],
      ['sahil', 'Sahil Khurana', 'sahil.k@thapar.edu', { branch: 'ENC', batch: 2026, cgpa: 7.9, skills: ['React', 'JavaScript'], interned: ['Zestly'],
        bio: 'Frontend intern at Zestly, now full-time there.' }],
    ];
    for (const [key, name, email, p] of seniors) {
      await addUser(key, name, email, 'senior');
      await profile(key, p);
    }

    // ----- drives -----
    const job = {};
    const addJob = async (key, companyName, by, j) => {
      job[key] = (await db.run(`INSERT INTO jobs (company_id, posted_by, title, type, pay, location, description, skills, min_cgpa, branches,
          max_backlogs, batches, deadline, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [company[companyName], user[by], j.title, j.type, j.pay, j.location, j.desc, J(j.skills), j.min || 0, J(j.branches || []),
        j.backlogs === undefined ? null : j.backlogs, J(j.batches || []), t(j.deadline), t(-(j.age || 120))])).id;
    };
    await addJob('sde', 'Kestrel Cloud', 'rahul', { title: 'SDE Intern', type: 'internship', pay: '₹80,000 / month', location: 'Bengaluru', deadline: 50,
      skills: ['Java', 'DSA', 'SQL', 'AWS'], min: 7.5, branches: ['COE', 'CSE', 'ENC'], backlogs: 0, batches: [2027],
      desc: 'Six-month internship on the storage team. You will ship features to production in your second week.' });
    await addJob('fe', 'Zestly', 'priya', { title: 'Frontend Engineer Intern', type: 'internship', pay: '₹60,000 / month', location: 'Gurugram', deadline: 18,
      skills: ['React', 'JavaScript', 'CSS', 'Git'], min: 7.0, backlogs: 1, batches: [2027],
      desc: 'Build the ordering flow used by 2 million people a month. PPO for strong performers.' });
    await addJob('ba', 'Ledgerline Consulting', 'neha', { title: 'Business Analyst', type: 'job', pay: '₹9 LPA', location: 'Gurugram', deadline: 120,
      skills: ['Excel', 'SQL', 'Power BI', 'Communication'], min: 7.0, backlogs: 0, batches: [2027],
      desc: 'Work with partners on market-entry and pricing projects for retail clients.' });
    await addJob('be', 'Paywave', 'admin', { title: 'Backend Developer', type: 'job', pay: '₹14 LPA', location: 'Noida', deadline: 72,
      skills: ['Node.js', 'SQL', 'System Design', 'Git'], min: 8.0, branches: ['COE', 'CSE', 'ENC'], backlogs: 0, batches: [2027],
      desc: 'Own APIs that move ₹500 crore a month for small merchants.' });
    await addJob('ds', 'Northwind Analytics', 'karan', { title: 'Data Science Intern', type: 'internship', pay: '₹50,000 / month', location: 'Remote', deadline: 96,
      skills: ['Python', 'Machine Learning', 'Pandas', 'SQL'], min: 7.5, branches: ['COE', 'CSE', 'ENC', 'ECE'], backlogs: 1, batches: [2027, 2028],
      desc: 'Forecast demand for 3,000 stores. Mentorship from a senior data scientist.' });
    await addJob('quant', 'Quantix Capital', 'meera', { title: 'Quant Analyst', type: 'job', pay: '₹22 LPA', location: 'Mumbai', deadline: 140,
      skills: ['C++', 'DSA', 'Probability', 'Python'], min: 8.5, branches: ['COE', 'CSE', 'ENC', 'ECE', 'EE'], backlogs: 0, batches: [2027],
      desc: 'Research and test trading signals with the Mumbai desk.' });
    await addJob('pa', 'Kestrel Cloud', 'rahul', { title: 'Product Analyst', type: 'job', pay: '₹16 LPA', location: 'Bengaluru', deadline: 160,
      skills: ['SQL', 'Product Management', 'Excel', 'Communication'], min: 8.0, backlogs: 0, batches: [2027],
      desc: 'Turn usage data into product decisions for the developer console.' });
    await addJob('get', 'Zestly', 'priya', { title: 'Graduate Engineer Trainee, Operations', type: 'job', pay: '₹7 LPA', location: 'Gurugram', deadline: 140,
      skills: ['AutoCAD', 'Excel', 'Operations'], min: 6.5, branches: ['ME', 'CHE', 'CIE'], backlogs: 2, batches: [2027],
      desc: 'Design and run cloud-kitchen layouts across North India.' });
    await addJob('growth', 'TIET Venture Lab', 'admin', { title: 'Growth Marketing Associate', type: 'gig', pay: '₹8,000 / month stipend', location: 'On campus', deadline: 240,
      skills: ['Marketing', 'Canva', 'Communication'], desc: 'Help two incubated startups grow their first 1,000 users. 8 hours a week.' });
    await addJob('ra', 'Applied ML Lab, CSED', 'admin', { title: 'Research Assistant', type: 'gig', pay: '₹10,000 / month', location: 'On campus', deadline: 216,
      skills: ['Python', 'Machine Learning', 'Research'], min: 7.0, desc: 'Label and model satellite crop data with a faculty research group. Co-authorship possible.' });
    await addJob('robo', 'Thapar Robotics Society', 'admin', { title: 'Mechanical Design Volunteer', type: 'gig', pay: 'Certificate + travel to Robocon', location: 'On campus', deadline: 190,
      skills: ['SolidWorks', 'AutoCAD', '3D Printing'], desc: 'Design the chassis for this year’s Robocon rover.' });

    // ----- applications, swipes, offers, chats -----
    const app = async (studentKey, jobKey, status, { super: isSuper = 0, appliedH, respondedH = null, decision = null, oaH = null, ivH = null } = {}) => {
      await db.run('INSERT INTO swipes (student_id, job_id, direction, swiped_at) VALUES (?, ?, ?, ?)', [user[studentKey], job[jobKey], isSuper ? 'super' : 'right', t(-appliedH)]);
      const sp = await db.get('SELECT * FROM student_profiles WHERE user_id = ?', [user[studentKey]]);
      const jr = await db.get('SELECT j.*, c.name AS company_name FROM jobs j JOIN companies c ON c.id = j.company_id WHERE j.id = ?', [job[jobKey]]);
      const nm = (await db.get('SELECT name FROM users WHERE id = ?', [user[studentKey]])).name;
      const letter = coverLetter(nm, sp, jr, jr.company_name);
      return (await db.run(`INSERT INTO applications (student_id, job_id, cover_letter, is_super, status, recruiter_decision, applied_at, responded_at, oa_date, interview_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [user[studentKey], job[jobKey], letter, isSuper, status, decision,
        t(-appliedH), respondedH === null ? null : t(-respondedH), oaH === null ? null : t(oaH), ivH === null ? null : t(ivH)])).id;
    };
    const msg = async (thread, who, text, h) => await db.run('INSERT INTO messages (thread, sender_id, text, sent_at) VALUES (?, ?, ?, ?)', [thread, who ? user[who] : null, text, t(-h)]);

    // Riya: two offers, one interview, one shortlist (good for testing TC-07 live)
    const riyaBa = await app('riya', 'ba', 'offer', { appliedH: 200, respondedH: 170, decision: 'shortlist', oaH: -150, ivH: -100 });
    const riyaPa = await app('riya', 'pa', 'offer', { appliedH: 180, respondedH: 160, decision: 'shortlist', ivH: -60 });
    await app('riya', 'quant', 'interview', { appliedH: 90, respondedH: 70, decision: 'shortlist', oaH: -40, ivH: 30 });
    const riyaFe = await app('riya', 'fe', 'shortlisted', { appliedH: 50, respondedH: 14, decision: 'shortlist' });
    await db.run(`INSERT INTO offers (app_id, amount, unit, joining_bonus, location, start_date, ppo, created_at) VALUES (?, 900000, 'year', 50000, 'Gurugram', '2027-07-01', 0, ?)`, [riyaBa, t(-30)]);
    await db.run(`INSERT INTO offers (app_id, amount, unit, joining_bonus, location, start_date, ppo, created_at) VALUES (?, 1600000, 'year', 100000, 'Bengaluru', '2027-07-15', 0, ?)`, [riyaPa, t(-20)]);
    await msg(`app-${riyaFe}`, null, "It's a match. Zestly shortlisted this application for Frontend Engineer Intern. Say hello!", 14);
    await msg(`app-${riyaFe}`, 'priya', 'Hi Riya! Loved the Campus Eats project. Are you free for a quick call on Thursday?', 13);
    await msg(`app-${riyaFe}`, 'riya', 'Hi Priya, thank you! Thursday after 4 PM works for me.', 12);
    for (const [id, co] of [[riyaBa, 'Ledgerline Consulting'], [riyaPa, 'Kestrel Cloud']]) {
      await msg(`app-${id}`, null, `It's a match. ${co} shortlisted this application. Say hello!`, 160);
    }

    // Zestly's blind review queue (Super Apply first) and an overdue application
    await app('rohan', 'fe', 'applied', { super: 1, appliedH: 2 });
    await app('dev', 'fe', 'applied', { appliedH: 26 });
    await app('meher', 'fe', 'applied', { appliedH: 120 });
    await app('kabir', 'get', 'applied', { appliedH: 20 });
    await app('sana', 'fe', 'rejected', { appliedH: 110, respondedH: 70, decision: 'reject' });

    // A student who is already placed
    const nkQuant = await app('nikhil', 'quant', 'offer', { appliedH: 300, respondedH: 280, decision: 'shortlist', oaH: -250, ivH: -200 });
    await db.run(`INSERT INTO offers (app_id, amount, unit, joining_bonus, location, start_date, ppo, status, created_at) VALUES (?, 2200000, 'year', 200000, 'Mumbai', '2027-07-01', 0, 'accepted', ?)`, [nkQuant, t(-150)]);

    // Other companies
    const anSde = await app('ananya', 'sde', 'interview', { appliedH: 100, respondedH: 80, decision: 'shortlist', oaH: -50, ivH: 40 });
    await msg(`app-${anSde}`, null, "It's a match. Kestrel Cloud shortlisted this application for SDE Intern. Say hello!", 80);
    await app('ananya', 'quant', 'applied', { appliedH: 22 });
    const saBa = await app('sana', 'ba', 'oa', { appliedH: 90, respondedH: 60, decision: 'shortlist', oaH: 22 });
    await msg(`app-${saBa}`, null, "It's a match. Ledgerline Consulting shortlisted this application for Business Analyst. Say hello!", 60);
    await app('meher', 'ds', 'applied', { appliedH: 100 });
    await app('ishaan', 'ds', 'applied', { appliedH: 45 });

    // ----- community -----
    await db.run('INSERT INTO referrals (student_id, senior_id, company_id, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [user.riya, user.aditya, company['Kestrel Cloud'], 'Hi Aditya, I’m in third year COE and preparing for the Kestrel SDE internship. Could you refer me or share what the team looks for?', 'pending', t(-6)]);
    await db.run('INSERT INTO referrals (student_id, senior_id, company_id, message, status, reply, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [user.kabir, user.sahil, company.Zestly, 'Hi Sahil, I applied for the GET Operations role. Any tips for the interview?', 'accepted',
        'Referred you to the ops hiring manager. Brush up on kitchen layout basics and be ready to talk about your go-kart project.', t(-40)]);

    const exp = async (who, co, role, year, rounds, verdict, tips) => await db.run('INSERT INTO experiences (company_id, author_id, role, year, rounds, verdict, tips, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [company[co], user[who], role, year, J(rounds), verdict, tips, t(-300)]);
    await exp('aditya', 'Kestrel Cloud', 'SDE Intern', 2025, ['Online test: 2 DSA problems (graphs and sliding window), 90 minutes', 'Technical 1: design an LRU cache, then questions on DB indexing',
      'Technical 2: deep dive into my project, plus OS basics (paging, deadlocks)', 'HR: why Kestrel, and a conflict-in-a-team story'], 'selected',
    'They care a lot about explaining your thinking out loud. Revise SQL joins; I got a surprise query question.');
    await exp('nidhi', 'Ledgerline Consulting', 'Business Analyst', 2025, ['Aptitude and case-based online test', 'Guesstimate: number of cars sold in Punjab per year',
      'Case interview: market entry for an EV charging startup', 'Partner fit round'], 'selected', 'Structure every answer. Practise 10 guesstimates out loud before the day.');
    await exp('sahil', 'Zestly', 'Frontend Engineer Intern', 2025, ['Take-home: build a menu filter in React (48 hours)', 'Live coding: debounce and closures', 'Culture fit with the engineering manager'],
      'selected', 'Keep the take-home small and polished. They read your README.');
    await exp('nidhi', 'Northwind Analytics', 'Data Science Intern', 2024, ['Online test: Python and statistics MCQs', 'Case: forecast footfall for a mall with messy data', 'Discussion of a past ML project'],
      'rejected', 'Know the bias-variance trade-off cold. I lost marks for not checking data leakage.');

    // Hackathon team-up: Meher already likes Riya; Riya and Dev are already a team
    await db.run("INSERT INTO team_swipes (student_id, target_id, direction, swiped_at) VALUES (?, ?, 'right', ?)", [user.meher, user.riya, t(-10)]);
    await db.run("INSERT INTO team_swipes (student_id, target_id, direction, swiped_at) VALUES (?, ?, 'right', ?)", [user.riya, user.dev, t(-30)]);
    await db.run("INSERT INTO team_swipes (student_id, target_id, direction, swiped_at) VALUES (?, ?, 'right', ?)", [user.dev, user.riya, t(-29)]);
    const tm = (await db.run('INSERT INTO team_matches (student_a, student_b, created_at) VALUES (?, ?, ?)', [user.riya, user.dev, t(-29)])).id;
    await msg(`team-${tm}`, null, 'You both want to team up for the next hackathon. Plan your idea here.', 29);
    await msg(`team-${tm}`, 'dev', 'Smart India Hackathon? I can take the frontend.', 28);

    // Tanvi uploaded a marksheet that the placement cell still has to check (a sample image).
    const sheet = marksheetSvg('Tanvi Bansal', '102415077', 'Electrical Engineering', 8.4);
    await db.run('INSERT INTO documents (user_id, kind, file_name, mime, size, data, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [user.tanvi, 'marksheet', 'tanvi-sem5-marksheet.svg', 'image/svg+xml', sheet.length, toBase64(sheet), t(-5)]);

    // Activity log history
    const log = async (who, action, details, h) => db.run('INSERT INTO audit_log (actor_id, action, details, created_at) VALUES (?, ?, ?, ?)', [user[who], action, details, t(-h)]);
    await log('admin', 'recruiter.approve', 'Priya Nair <priya@zestly.in>', 700);
    await log('admin', 'drive.create', 'Backend Developer at Paywave (4 students notified)', 120);
    await log('admin', 'policy.update', 'super_quota: 2 → 3', 96);
    await log('neha', 'offer.send', 'Business Analyst at Ledgerline Consulting: ₹900000 per year', 30);
    await log('rahul', 'offer.send', 'Product Analyst at Kestrel Cloud: ₹1600000 per year', 20);

    // ----- notifications -----
    const note = async (who, text, link, h, read = 0) => await db.run('INSERT INTO notifications (user_id, text, link, is_read, created_at) VALUES (?, ?, ?, ?, ?)', [user[who], text, link, read, t(-h)]);
    await note('riya', 'You have an offer from Kestrel Cloud for Product Analyst!', '#offers', 20);
    await note('riya', 'You have an offer from Ledgerline Consulting for Business Analyst!', '#offers', 30, 1);
    await note('riya', "It's a match! Zestly shortlisted you for Frontend Engineer Intern.", `#chat/app-${riyaFe}`, 14);
    await note('riya', 'Interview scheduled for Quant Analyst at Quantix Capital.', '#tracker', 40, 1);
    await note('priya', 'Super Apply for Frontend Engineer Intern', '#candidates', 2);
    await note('admin', 'Vikram Batra from Paywave is waiting for approval.', '#recruiters', 20);
    await note('aditya', 'Riya Sharma asked you for a referral.', '#requests', 6);
  });
  return true;
}

module.exports = { seed, DEMO_PASSWORD };
