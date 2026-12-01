# SwipeHire TIET

A campus job and internship matching platform for Thapar Institute, deployed on **Amazon Web Services** for the Cloud Computing lab project. (The application itself started as the UCS503 Software Engineering project.)

Students swipe on job cards: right to apply, left to skip, up to save. Recruiters swipe back on candidates **without seeing their name or photo**. When both say yes, it's a match and a chat opens.

**Version 2** adds resume PDF upload, CGPA verification by the placement cell, email alerts, Excel exports, AI-written cover letters, interview calendar invites with reminders, forgot password and email confirmation, login lockout, an activity log, dark mode, an installable app, optional MySQL and one-click deployment.

**Live demo:** https://d2cb4rmw88099b.cloudfront.net. Click any demo account on the login page; every password is `demo1234`.

**Author:** Ashmit Kumar Dharma (1024030738). Cloud Computing (Lab), Thapar Institute of Engineering & Technology. Submitted to Ms. Ishani Rana.

---

## Cloud deployment on AWS

![SwipeHire AWS deployment architecture](docs/architecture.png)

The live site runs in **ap-southeast-2 (Sydney)**. A single CloudFormation stack ([`aws/preview.yaml`](aws/preview.yaml)) creates everything:

| AWS service | What it does |
|---|---|
| **CloudFront** | Public HTTPS address, HTTP → HTTPS redirect, gzip, global edge caching |
| **Elastic Beanstalk** | Launches, health-checks and redeploys the app (single-instance environment) |
| **EC2 t3.micro** | Runs the Docker container (`nginx:1.28-alpine`) on Amazon Linux 2023, IMDSv2 only |
| **CloudFormation** | Infrastructure as code: IAM roles, Beanstalk environment, CloudFront distribution |
| **IAM** | Beanstalk service role and EC2 instance profile (AWS-managed policies) |
| **S3** | Stores the versioned application ZIPs Beanstalk deploys |
| **CloudWatch Logs** | nginx and app logs, 7-day retention |

The deployed page is the **browser edition** (`npm run build:demo`). It bundles the UI, an in-browser copy of the API with the same business rules, and the sample data into one `index.html`, so each visitor gets their own copy of the data.

**How a new version goes live**

```powershell
npm run build:demo
./aws/package-preview.ps1 -BundlePath dist/swipehire-aws-preview-v4.zip
```

Then, in the Elastic Beanstalk console, use **Upload and deploy** with that ZIP. In CloudFront, create an **invalidation** for `/*`.

**Production design.** [`aws/swipehire.yaml`](aws/swipehire.yaml) and [`aws/deploy.ps1`](aws/deploy.ps1) run the full Node.js server behind an Application Load Balancer (ACM certificate), with RDS MySQL in private subnets, Secrets Manager, SES email and Route 53. See [SwipeHire on AWS](aws/README.md).

**Project documents:** [proposal](docs/submission/SwipeHire-1-Project-Proposal.pdf) · [architecture](docs/submission/SwipeHire-2-System-Architecture.pdf) · [report](docs/submission/SwipeHire-5-Project-Report.pdf) · [demo script](docs/DEMO.md) · [screenshots](docs/screenshots)

---

## Run it on a computer (5 minutes)

You need **Node.js 20 or newer** ([nodejs.org](https://nodejs.org), pick the LTS version).

```bash
npm install      # downloads the libraries (one time)
npm start        # starts the server
```

Open **http://localhost:3000**. On the login page, click any demo account. Every password is `demo1234`:

| Account | Role | What to show |
|---|---|---|
| riya.sharma@thapar.edu | Student | Swipe deck, Super Apply, undo, tracker with calendar invite, **two offers to compare**, resume upload |
| kabir.singh@thapar.edu | Student | ME, CGPA 6.7, 1 backlog. Most drives are **hidden, with the reason** |
| priya@zestly.in | Recruiter (Zestly) | **Blind review** queue, match, pipeline, Excel export |
| placement@thapar.edu | Placement cell | Dashboard + Excel report, **verify Tanvi's marksheet**, approve recruiters, shortlists, policies, activity and email logs |
| aditya.jain@thapar.edu | Senior | Answer a referral request, interview vault |

To start over with fresh sample data: stop the server, run `npm run reset`, then `npm start`.

```bash
npm test            # 18 automated tests, including TC-01 to TC-08 from the report
npm run dev         # restarts automatically when you edit a file
npm run build:demo  # builds dist/swipehire-demo.html, which runs entirely in a browser
```

---

## Optional settings

Everything works without these. Set them as environment variables (on Render: the **Environment** page).

| Variable | What it does | Example |
|---|---|---|
| `PORT` | Port to listen on | `3000` |
| `JWT_SECRET` | Secret for login tokens. Without it, one is created and saved in `.jwt-secret` | any long random text |
| `APP_URL` | Public address, used in email links | `https://swipehire-tiet.onrender.com` |
| `DATABASE_URL` | Use **MySQL / MariaDB** instead of SQLite | `mysql://user:pass@host:3306/swipehire` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | **Send real emails**. Without them, emails are only logged (Placement cell → Activity and email) and confirmation/reset links are shown on screen | Gmail: `smtp.gmail.com`, `587`, your address, an [app password](https://support.google.com/accounts/answer/185833) |
| `ANTHROPIC_API_KEY` | Turns on **Write with AI** for cover letters | `sk-ant-…` |
| `ANTHROPIC_MODEL` | Which Claude model writes letters | `claude-haiku-5-5` (default) |

On Windows PowerShell set a variable like this: `$env:SMTP_HOST="smtp.gmail.com"; npm start`

For the AWS deployment, see [SwipeHire on AWS](aws/README.md).

### Using MySQL

1. Create an empty database: `CREATE DATABASE swipehire CHARACTER SET utf8mb4;`
2. Start with `DATABASE_URL=mysql://user:password@localhost:3306/swipehire npm start`

The tables (`server/core/schema.mysql.js`) and sample data are created on first start. All 18 tests pass on both SQLite and MariaDB 10.11: `TEST_MYSQL_URL=mysql://user:pass@127.0.0.1:3306 npm test`

---

## Put it online for free (Render)

Do this once from any computer with a browser (a lab PC is fine):

1. Make a free account on [github.com](https://github.com) and create a new repository called `swipehire-tiet`.
2. Upload this folder's files to it (on the repository page: **Add file → Upload files**, then drag everything in except `node_modules`).
3. Make a free account on [render.com](https://render.com) and sign in with GitHub.
4. Click **New → Blueprint**, pick the `swipehire-tiet` repository, and click **Apply**. Render reads `render.yaml` and sets everything up.
5. After 2–3 minutes you get a link like `https://swipehire-tiet.onrender.com`. Open it on any phone and tap **Install the app** in the menu.

Notes:
- The free plan sleeps after 15 minutes without visitors. The first visit after that takes about 30 seconds.
- On the free plan the SQLite file is reset whenever the app restarts, which brings back the sample data. For data that stays, set `DATABASE_URL` to a free hosted MySQL database (for example from Aiven or TiDB Cloud).
- A `Dockerfile` is included for Railway, Fly.io or any Docker host.

---

## How the project is organised

```
swipehire/
├── public/                  ← FRONTEND (what users see)
│   ├── index.html           ← one empty <div id="app">; JavaScript draws every screen
│   ├── manifest.webmanifest ← makes it installable as an app
│   ├── sw.js                ← service worker: opens fast and works offline
│   ├── icons/               ← app icons
│   ├── css/style.css        ← all styling, including the dark theme
│   └── js/
│       ├── data.js          ← fixed labels, menus, icons
│       ├── storage.js       ← remembers who's logged in; api() talks to the backend
│       ├── helpers.js       ← popups, toasts, forms, PDF reading, Excel export, calendar files, AI, theme
│       ├── logic.js         ← small display rules (match colour, reply-rate badge)
│       ├── layout.js        ← sidebar / bottom tabs, notifications, email banner, router
│       ├── swipe.js         ← the swipe deck (drag, buttons, arrow keys)
│       ├── login.js         ← landing page, log in, sign up, forgot / reset password
│       ├── chat.js          ← chat after a match
│       ├── student.js       ← Discover, Saved, Tracker, Offers, Career help, Community, Profile + documents
│       ├── recruiter.js     ← Candidates (blind review), Pipeline, Drives
│       ├── admin.js         ← Overview, Drives, Verify CGPA, Shortlists, Recruiters, Policies, Activity and email
│       ├── senior.js        ← Referral requests, Interview vault
│       └── main.js          ← starts the app
│
├── server/                  ← BACKEND (rules and data)
│   ├── index.js             ← Express web server + background jobs (email sending, reminders)
│   ├── db.js                ← opens SQLite or MySQL behind one small interface
│   ├── mailer.js            ← sends queued emails over SMTP
│   ├── ai.js                ← optional AI cover letters (Claude API)
│   └── core/
│       ├── schema.js / schema.mysql.js ← database tables (ER diagram, Figure 2.7, plus v2 tables)
│       ├── routes.js        ← every API endpoint and which role can use it
│       ├── dispatch.js      ← security layer: checks login, role and password changes
│       ├── logic.js         ← business rules: eligibility, match score, cover letter, ATS, reply rate
│       ├── seed.js          ← sample data (all companies and people are fictional)
│       └── services/        ← one file per module from the report
│           ├── m1-auth-profile.js   (+ email confirmation, password reset, lockout, uploads)
│           ├── m2-drives.js         (+ CGPA verification, activity log, email log, Excel report)
│           ├── m3-swipe-match.js    (+ AI cover letters)
│           ├── m4-tracking.js       (+ interview reminders, resume access after a match)
│           ├── m5-career.js
│           └── m6-community.js
│
├── tests/api.test.js        ← 18 automated tests
├── demo/                    ← builds the browser-only demo (same server code, run in the browser)
├── Dockerfile, render.yaml  ← deployment
```

### How a swipe travels through the system

1. The student swipes right. `swipe.js` animates the card and calls `api('POST', '/api/swipes', …)`.
2. `server/index.js` receives the request and reads the login token.
3. `dispatch.js` checks the user is logged in, is a **student**, and that the token is newer than their last password change.
4. `m3-swipe-match.js` checks the email is confirmed, re-checks **eligibility** (including verified CGPA), writes the **cover letter**, saves the application and notifies the recruiter.
5. The answer goes back as JSON, and the UI shows "Applied" with a 10-second **Undo**.

---

## Where each requirement lives

| Requirement | Where it's implemented |
|---|---|
| FR-01, FR-02 thapar.edu / company emails only | `logic.js → checkEmailForRole`, `m1 → register` |
| FR-03 academic profile | `m1 → updateProfile`, Profile screen |
| FR-04, FR-05 drives and campus gigs | `m2 → createJob` |
| FR-06 notify only eligible students | `m2 → createJob` |
| FR-07 only eligible drives, with reasons | `logic.js → eligibility`, `m3 → deck` ("Hidden from you") |
| FR-08 match score, missing skills, countdown | `logic.js → matchScore` (skills 85% + CGPA 15%) |
| FR-09, FR-10 right = apply with cover letter, left = skip, up = save | `m3 → swipe`, `logic.js → coverLetter` |
| FR-11 Super Apply weekly quota | `m3 → swipe` (HTTP 429 when used up) |
| FR-12 undo within 10 seconds | `m3 → undo` |
| FR-13, FR-14 blind review; match opens chat | `m3 → recruiterDeck`, `m3 → decide` |
| FR-15 OA / interview / offer | `m4 → moveStage`, `m4 → sendOffer` |
| FR-16 tracker | `m4 → myApplications`, Tracker screen (with calendar invites) |
| FR-17, FR-18 compare offers; one-offer policy | `m4 → myOffers`, `m4 → acceptOffer` |
| FR-19 recruiter reply rate | `logic.js → replyStats` |
| FR-20 publish shortlist | `m2 → publishShortlist` |
| FR-21 ATS score and skill gap | `logic.js → atsCheck`, `logic.js → skillGap`; PDF text read in `helpers.js → pdfToText` |
| FR-22 – FR-24 referrals, interview vault, team-up | `m6-community.js` |
| SRS 3.2.4 placement cell verifies CGPA | `m1 → uploadDocument`, `m2 → decideVerification`, Verify CGPA screen |
| Notifications by email/push (report, M6) | `common.js → notify({ email: true })`, `server/mailer.js` |
| NFR-01 security | bcrypt passwords, common-password check, login lockout (5 tries / 15 min), JWT tokens cancelled on password reset, role checks on every endpoint, security headers, activity log |
| NFR-02 privacy | names, emails and resumes hidden from recruiters until a match; one-time links never shown in logs |
| NFR-04 reliability | one SQL schema for SQLite and MySQL; transactions for multi-step actions |
| NFR-05 maintainability | quota, undo window, overdue days, one-offer and verification rules are settings (Policies screen) |
| NFR-06 portability | responsive, installable app (PWA), dark mode, works offline for the app shell |

## Automated tests

`npm test` runs these (18 in total):

| ID | What it checks |
|---|---|
| TC-01 | `abc_be24@thapar.edu` registers; `abc@gmail.com` is refused |
| TC-02 | Kabir (ME, 6.7, 1 backlog) can't see the SDE Intern drive and sees why |
| TC-03 | Right swipe creates an application with a cover letter; undo works within 10 s only |
| TC-04 | The 4th Super Apply in a week is refused |
| TC-05 | Recruiter sees no name before swiping; right swipe makes a match and a chat |
| TC-06 | An application unanswered for over 3 days is overdue and lowers the reply rate |
| TC-07 | Accepting one of two offers declines the other and withdraws active applications |
| TC-08 | A student can't open recruiter or admin endpoints |
| v2 | New student: email confirmation → marksheet upload → placement cell verifies → applying works; changing CGPA asks for re-verification |
| v2 | Forgot password: link works once, old sessions stop working, weak passwords refused |
| v2 | Login locks after 5 wrong passwords and unlocks after 15 minutes |
| v2 | Resume PDF upload updates the resume text; recruiters can open it only after a match; the match is emailed |
| v2 | AI cover letter works when configured and explains when not |
| v2 | Interview reminders go out a day before, once |
| v2 | Activity log, Excel report data and email log are for the placement cell only |
| + | Business rules, new-drive notifications, hackathon team match |

---

## Technology

- **Frontend:** HTML, CSS and plain JavaScript (no framework); pdf.js reads resume PDFs and SheetJS writes Excel files, both loaded only when needed.
- **Backend:** Node.js + Express REST API.
- **Database:** SQLite by default (one file, no setup) or MySQL/MariaDB with `DATABASE_URL`.
- **Email:** Nodemailer over any SMTP server. **AI:** Claude API (optional).

## Troubleshooting

- **`npm install` fails on better-sqlite3 (Windows):** update to Node 20 or newer (LTS).
- **Port 3000 is busy:** `PORT=4000 npm start` (PowerShell: `$env:PORT=4000; npm start`).
- **Emails don't arrive:** check Placement cell → Activity and email → Email log. "Failed" shows the error from the mail server. With Gmail you need an app password, not your normal password.
- **"Install the app" doesn't appear:** browsers only offer it over https (Render) or on localhost, and not inside other apps' built-in browsers.
