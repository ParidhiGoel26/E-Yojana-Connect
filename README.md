# e-Yojana Connect

Find the Indian government schemes you are eligible for, in a minute. Enter a few details about yourself and the app recommends matching central schemes, explains why you matched, and lists the documents to carry.

**Live demo:** https://yojana-frontend-8x1h.onrender.com

> The backend runs on Render's free plan, so the first load after a period of inactivity can take 30-60 seconds while it wakes up.

## Features

- **Smart scheme matching:** filters by age, income, gender, category (SC/ST/OBC/General), minority status and disability, and ranks the most specific schemes first.
- **Why you matched and documents to carry:** every result card explains the match and lists documents such as Aadhaar or an income certificate.
- **Apply links:** each scheme links to its official page.
- **English and Hindi:** switch language from the header.
- **Copilot:** a help chat that answers questions about the schemes.
- **Dark theme** and a splash screen.
- **Admin panel:** password-protected page to add, edit, delete, approve or reject schemes, check them against official sites, and run an update on demand.
- **Daily auto-update:** a scheduled job syncs the scheme data, translates to Hindi, extracts new schemes from official sources using the Groq AI (held for review before going live), and verifies records against official pages.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, React Router, React Bootstrap |
| Backend | Node.js, Express |
| Database | MySQL (TiDB Cloud in production) |
| AI | Groq API |
| Hosting | Render (frontend and backend), TiDB Cloud (database) |

## Project structure

```
frontend/             React app (pages, components, i18n, css)
server/
  index.js            API entry point and daily job
  schemeLogic.js      scheme matching rules
  admin.js            admin API
  copilot.js          Copilot chat API
  data/schemes.csv    scheme dataset
  sync/               daily update pipeline
render.yaml           Render deployment blueprint
```

## Run locally

**Requirements:** Node.js (LTS), Git and MySQL.

1. Clone the repo
   ```bash
   git clone https://github.com/ParidhiGoel26/E-Yojana-Connect.git
   cd E-Yojana-Connect
   ```
2. Create the database in MySQL
   ```sql
   CREATE DATABASE eyojanaconnect CHARACTER SET utf8mb4;
   ```
3. Create `server/.env` (see `server/.env.example`)
   ```
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=eyojanaconnect
   GROQ_API_KEY=your_groq_key      # optional: Hindi, AI update, Copilot
   ADMIN_PASSWORD=choose_a_password
   ```
4. Start the backend (tables and the 32 schemes are created on first start)
   ```bash
   cd server
   npm install
   node index.js
   ```
5. Start the frontend in a second terminal
   ```bash
   cd frontend
   npm install
   npm start
   ```

Open http://localhost:3000. The admin login is at `/admin-login`.

## Deployment

The repo includes a `render.yaml` blueprint. It creates a Render web service for the backend (`server`) and a static site for the frontend (`frontend`). Set the `DB_*`, `GROQ_API_KEY` and `ADMIN_PASSWORD` variables on the backend. The frontend reads the backend address from `REACT_APP_API_URL`. For a cloud database that requires TLS, set `DB_SSL=true`.

## Adding schemes

Use the admin panel, or add rows to `server/data/schemes.csv`. Income `100000000` means no income limit. Schemes saved from the admin panel are locked, so the daily update will not overwrite them.

## Note on data

The scheme data is a curated sample of central schemes. Check details with the official website before applying.
