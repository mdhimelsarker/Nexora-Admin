# NEXORA Workforce Management

A responsive, frontend-only workforce management dashboard demo for NEXORA TECHNOLOGIES. All employee, attendance, leave, location, verification, notification, and audit records are generated sample data.

## Run locally

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. Create a production build with:

```powershell
npm run build
```

`npm run build` runs the TypeScript project checks and then produces the static site in `dist/`. `npm run lint` runs Oxlint.

## Demo features

- Responsive sidebar navigation and workspace header.
- Overview dashboard with attendance, department and monthly charts.
- Employee directory with search, filters, sorting, pagination, profile drawer, create/edit and activation controls.
- Attendance history with daily/weekly/monthly filtering, corrections and CSV export.
- Leaflet / OpenStreetMap location and workplace maps with clearly labelled simulated coordinates.
- Geofence editing with map-based coordinate picking and configurable radius.
- Field assignments, route previews and local status actions.
- Leave request review, status actions and sample leave balances.
- Face registration and verification history with no biometric templates.
- Report filters, charts, print view and CSV exports.
- Department and designation management, notifications, audit log and settings.
- Browser `localStorage` persistence under `nexora-workforce-demo-v1`.
- Light/dark appearance and selectable accent colors.

Changes made in the demo persist in the current browser profile. To start over, remove the `nexora-workforce-demo-v1` entry from the browser's local storage and reload.

## Technology

React, TypeScript, Vite, Tailwind CSS, shadcn-style Radix UI primitives, Lucide React, Recharts, React Router and React-Leaflet.

## Data architecture

The UI reads the existing demo view model through a shared data provider. Business writes go through typed domain repositories under `src/data/repositories/`; the demo repository persists to the existing `nexora-workforce-demo-v1` localStorage key. Repository results distinguish demo and future Firebase sources and represent permission, validation, availability and write failures.

Firestore-ready document contracts are defined separately from the current display-oriented demo types. They use distinct document IDs and employee numbers, stable organization references, date-only values, timestamp-compatible values, and source metadata. These contracts do not initialize or connect Firebase. There is no Firebase provider implementation or automatic upload/migration in this phase.

## Firebase Authentication preparation

Admin authentication is an opt-in application mode. Copy `.env.example` to `.env.local`, provide the Firebase Web App configuration from the `attendflow-himel` Firebase project, and set `VITE_APP_MODE=firebase` to use the protected admin sign-in flow. The default remains `demo`, which preserves the existing localStorage experience. Admin accounts are not registered from the client; an authorized trusted process must provision each `admin_memberships/{uid}` record. See [docs/firebase-admin-auth.md](./docs/firebase-admin-auth.md) for the membership contract and [docs/workspace-security-architecture.md](./docs/workspace-security-architecture.md) for the Phase 2.2 workspace design, compatibility blockers, and test status.

In Firebase mode, the existing administrative route paths remain protected, but business data is intentionally not connected in this phase. Authorized routes show an integration placeholder instead of demo records. Firebase Rules are not deployed by this project.

## Demo boundaries

This project has no login, backend, database, or live employee tracking. Location markers, attendance, leave decisions and audit entries are simulated client-side data. CSV downloads contain demo records only. Map tiles are loaded from OpenStreetMap.
