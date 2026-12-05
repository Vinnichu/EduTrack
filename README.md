<<<<<<< HEAD
# MPC EduTrack - Student & Faculty Portal

React + Express + SQLite academic portal (JWT auth, bcrypt, quizzes, Python lab).
Requires Node.js 22.13 or newer.

## Setup

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
# edit .env: set JWT_SECRET (32+ chars) and ADMIN_PASSWORD
npm run dev               # http://localhost:5001
```

The database (`data/edutrack.db`) and the admin account are created automatically on first run.
To keep existing data, copy your old `data/` folder into the project.

## Production

```bash
npm run build
NODE_ENV=production npm start     # Windows: set NODE_ENV=production && npm start
```

## Useful commands

`npm run db:status`, `npm run db:users`, `npm run db:backup`, `npm run db:demo`
=======
# EduTrack
>>>>>>> 1f2f603ea0cd579de5c555f5073542fd1996b804
