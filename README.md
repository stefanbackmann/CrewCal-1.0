# CrewCal – Maritime Crew Roster & MLC 2006 Compliance

A full-featured maritime crew scheduling and compliance web application.

## Features

- **Roster Management** — Week/month view with drag & drop shift assignment
- **MLC 2006 Compliance** — Automatic rest-hour calculation (R1–R5 rules)
- **KS-0300 Report** — NMA format rest-hours export with PDF preview
- **Shift Templates** — Premade shifts draggable onto crew members
- **Vessel Management** — Multi-vessel fleet support (optimised for ferries)
- **Crew Directory** — Searchable crew list with contact details
- **Shift Requests** — Swap, relief and giveaway with admin approval workflow
- **Forum** — Channel-based crew communication with image uploads
- **Permission System** — Granular read/write/admin capability control
- **Progressive Web App** — Installable on iOS and Android

## Getting Started

### Prerequisites
- Node.js 18+ 
- npm 9+

### Install & Run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Build for Production

```bash
npm run build
npm run preview
```

The `dist/` folder contains a fully self-contained PWA ready for deployment.

## Deployment

Deploy the `dist/` folder to any static hosting provider:

- **Vercel**: `vercel --prod`
- **Netlify**: drag & drop the `dist/` folder
- **nginx / Apache**: serve the `dist/` folder as a static site

For proper PWA behaviour (offline support, "Add to Home Screen"), the app must be served over **HTTPS**.

## Tech Stack

- React 18 (hooks, no external UI library)
- Vite 5 (build tool)
- vite-plugin-pwa (service worker & manifest)
- All MLC logic is pure JavaScript — no external dependencies

## MLC 2006 Rules Implemented

| Rule | Description |
|------|-------------|
| R1 | ≥ 10 hours rest in any 24-hour period |
| R2 | ≥ 77 hours rest in any 168-hour (7-day) period |
| R3 | Rest may be split into max 2 periods; longest ≥ 6 hours |
| R4 | No more than 14 hours continuous work |
| R5 | Average ≤ 56 hours/week over any 12-week period |

Rest is automatically derived from work hours — no manual rest entries needed.

## License

Private / proprietary. All rights reserved.
