# MedCam — Smart Patient Care & Medicine Tracker

[![Node.js](https://img.shields.io/badge/Node.js-Express%205-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Capacitor](https://img.shields.io/badge/Capacitor-Android%206-119EFF?logo=capacitor&logoColor=white)](https://capacitorjs.com/)
[![Gemini AI](https://img.shields.io/badge/Google%20GenAI-Health%20Guide-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

**MedCam** is a full-stack web and Android (Capacitor) healthcare companion designed to simplify medication adherence, inventory tracking, emergency alerts, and caretaker monitoring. It supports dedicated workflows for **Patients** and **Caretakers**, backed by **Firebase Authentication**, **Cloud Firestore** (with strict security rules), an **Express.js** backend proxy for **Google Gemini AI** health guidance, and **offline-first synchronization**.

---

## ✨ Key Features

### 👤 Role-Based Patient & Caretaker Workflows
- **Patients**: Schedule medications, log taken/skipped/snoozed doses, track inventory, view adherence reports, and trigger emergency SOS alerts.
- **Caretakers**: Link to patient accounts via email lookup, monitor real-time adherence dashboards, manage patient medication schedules, and receive automated escalation or SOS alerts.
- **Strict Access Control**: Enforced via [`firestore.rules`](./firestore.rules) with default-deny policies and explicit validation for accepted `caretakerPatients` relationships.

### 💊 Medication & Stock Management
- Flexible scheduling: daily, interval-based, specific days of the week/month, custom instructions, and meal timing (before/after meals).
- **Inventory & Refill Tracking**: Tracks initial stock, current stock, quantity per dose, and low-stock thresholds with automatic decrement on dose logging.

### ⏱️ Escalation Engine & Native Notifications
- **Client-Side Escalation Engine** ([`Frontend/js/escalation.js`](./Frontend/js/escalation.js)): Monitors overdue doses against configurable grace periods and transitions doses (`PENDING` → `AWAITING_CARETAKER`) using atomic Firestore transactions (`runTransaction`) and deterministic alert IDs to prevent duplicate notifications.
- **Android Native Alerts** ([`Frontend/js/notifications.js`](./Frontend/js/notifications.js)): Integrates `@capacitor/local-notifications` (with interactive `TAKEN`, `SKIP`, and `SNOOZE` actions) and `@capacitor/haptics`, with Web Notifications fallback in browsers.
- **Emergency SOS**: Dedicated SOS trigger creating `sosAlerts` documents for immediate caretaker attention.

### 🤖 AI Health Guide
- Server-side endpoint (`POST /api/ai/health-guide`) powered by `@google/genai` ([`Backend/aiHealthGuide.js`](./Backend/aiHealthGuide.js)).
- **Security & Safety Controls**:
  - Verifies Firebase ID tokens cryptographically (`RS256`) against Google's public x509 certificates.
  - Per-user rate limiting (10 requests/minute).
  - Strict input validation, HTML/script sanitization, and safety checks that block prescriptive or diagnostic language and enforce medical disclaimers.

### 📴 Offline-First Synchronization
- Local caching of user profile, medicines, doses, and alerts with a queued sync manager ([`Frontend/js/offline-store.js`](./Frontend/js/offline-store.js)) to preserve actions when offline.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | HTML5, CSS3 (`android-glass.css`), Modular Vanilla JavaScript (ES6+), Firebase Web SDK v11 |
| **Backend** | Node.js, Express 5, `dotenv`, `cors`, `@google/genai` |
| **Database & Auth** | Firebase Authentication & Cloud Firestore |
| **Mobile Wrapper** | Capacitor 6 (`@capacitor/android`, `local-notifications`, `haptics`, `dialog`, `status-bar`, `app`) |
| **Deployment** | Vercel (`vercel.json`), Render (`render.yaml`), Firebase Hosting (`firebase.json`) |

---

## 📂 Project Structure

```text
MedCam/
├── android/                     # Native Android Capacitor project
├── api/
│   └── index.js                 # Vercel serverless entrypoint
├── Backend/
│   ├── aiHealthGuide.js         # Firebase token verification, rate limiter, & Gemini AI Health Guide
│   ├── package.json             # Backend dependencies & scripts
│   ├── server.js                # Express app (API routes + static Frontend serving)
│   └── test-healthGuide.js      # Unit & integration tests for AI Health Guide
├── Frontend/
│   ├── css/                     # Stylesheets (android-glass.css, style.css)
│   ├── js/                      # Modular app logic (app, firebase, escalation, health-guide, offline-store, etc.)
│   ├── pages/                   # Multi-page & view templates (dashboard, login, signup, stock, reports, etc.)
│   └── index.html               # Primary SPA entry point
├── .env.example                 # Environment variable template
├── capacitor.config.json        # Capacitor configuration (com.medproject.app)
├── firebase.json                # Firebase Hosting & Firestore rules config
├── firebase-blueprint.json        # Firestore collections & schema blueprint
├── firestore.rules              # Cloud Firestore security rules
├── package.json                 # Root scripts & Capacitor/Express dependencies
├── render.yaml                  # Render deployment blueprint
├── server.js                    # Root entrypoint (loads Backend/server.js)
└── vercel.json                  # Vercel routing & build config
```

---

## ⚙️ Local Setup & Installation

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+ recommended)
- A Firebase project with **Authentication (Email/Password)** and **Cloud Firestore** enabled
- A **Google Gemini API Key** (for the AI Health Guide endpoint)
- *(Optional)* Android Studio & JDK for building the Android APK via Capacitor

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/vedpatil77/MedCam.git
cd MedCam

# Install root dependencies
npm install

# Install backend dependencies
cd Backend && npm install && cd ..
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in the project root (and/or `Backend/.env`) and add your Gemini API key:

```env
PORT=3000
NODE_ENV=development
GEMINI_API_KEY=your_gemini_api_key_here
```

> **Note:** Update [`firebase-applet-config.json`](./firebase-applet-config.json) and [`Frontend/js/firebase.js`](./Frontend/js/firebase.js) if connecting to your own Firebase project.

### 3. Run the Application

```bash
npm start
```

The server starts on `http://0.0.0.0:3000` and serves both the Express API and the `Frontend/` static application.

### 4. Run AI Health Guide Tests

```bash
node Backend/test-healthGuide.js
```

---

## 📱 Android Build (Capacitor)

```bash
# Sync web assets and plugins to the Android project
npm run cap:sync

# Open the Android project in Android Studio
npm run cap:open
```

---

## 🔌 Backend API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Health check returning server status |
| `POST` | `/api/ai/health-guide` | Bearer (Firebase ID Token) | Validates symptom details and returns structured, non-diagnostic AI health guidance |

---

## 🚀 Deployment

- **Render**: Configured via [`render.yaml`](./render.yaml) (`cd Backend && npm install` / `cd Backend && npm start`). Set `GEMINI_API_KEY` in environment variables.
- **Vercel**: Configured via [`vercel.json`](./vercel.json) routing `/api/*` to [`api/index.js`](./api/index.js) and static assets to `Frontend/`.
- **Firebase Hosting & Rules**: Configured via [`firebase.json`](./firebase.json) and [`firestore.rules`](./firestore.rules).

---

## ⚠️ Medical Disclaimer

MedCam and its AI Health Guide are intended strictly for medication organization and informational support. They do **not** provide medical diagnoses, clinical treatment plans, or prescriptions. Always consult a qualified healthcare professional for medical advice or emergencies.

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](./LICENSE) file for details.
