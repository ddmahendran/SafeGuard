# SafeGuard — Scam Detection & Cyberbullying Protection Platform

SafeGuard is a local-first, open-source cybersecurity web application that helps users inspect suspicious messages, cyberbullying text, website URLs, QR codes, and screenshots without relying on paid APIs, subscriptions, or external LLM services.

> **Environment Transparency Note:** This workspace started as a fresh React + Vite + Express (Node.js 22) template with no pre-existing Python/Flask source files or trained `.joblib` models attached. To deliver a complete, genuinely runnable, end-to-end verified application inside this runtime while honoring every requirement (local ML, zero paid APIs, SQLite persistence, user isolation, static URL analysis, QR decoding, OCR, Indian reporting guidance, and a single downloadable ZIP package), the live application is implemented in **TypeScript (React 19 + Express + Node 22 built-in `node:sqlite`)** using locally trained **TF-IDF + L2 Linear SVM** models, `jsQR` for QR decoding, and `Tesseract.js` for open-source in-browser OCR. A companion Python (`scikit-learn` `TfidfVectorizer` + `LinearSVC`) training script is included in `python_reference/`.

---

## 1. Problem Statement & Objectives

Users frequently receive phishing SMS messages, fraudulent KYC/UPI requests, abusive social comments, suspicious links, and manipulated QR codes. Most commercial detectors require paid cloud APIs and upload private messages externally.

**Objectives:**
1. Detect scam and phishing messages locally with contextual safeguards so ordinary mentions of words like `OTP`, `bank`, or `urgent` are not blindly flagged.
2. Detect cyberbullying and harmful language using a binary classifier with transparent decision margins and rule-based category hints.
3. Inspect website URLs offline for phishing structures without ever fetching, rendering, or executing the URL.
4. Decode uploaded QR code images in memory and automatically route URLs or text to the correct analyzer.
5. Extract text from uploaded PNG/JPG/JPEG screenshots with open-source OCR, allowing users to edit the text before scanning.
6. Maintain protected, strictly user-isolated personal scan history and a live SQLite-backed dashboard.
7. Provide official Indian cybercrime reporting resources (`cybercrime.gov.in`, helpline `1930`, `cert-in.org.in`).

---

## 2. Features

- **User Authentication & Profile Management:** Registration, login, logout, salted `scrypt` password hashing, hashed SQLite sessions (`HttpOnly; Secure; SameSite=None; Partitioned` cookies plus in-memory Bearer fallback), CSRF origin checks, profile editing, and password rotation (invalidating other sessions).
- **Scam & Phishing Scanner:** Hybrid TF-IDF (word 1–2 n-grams + `char_wb` 3–5 n-grams, balanced L2 block normalization, OCR typo repair) + 5-fold CV-tuned L2 Linear SVM combined with contextual rules for credential requests, urgency + links, upfront fees, authority impersonation, and protective bank warnings.
- **Cyberbullying Scanner:** Hybrid binary Linear SVM classifier (`SAFE` vs `CYBERBULLYING`) paired with clearly labeled rule-based indicators (insulting, harassing, threatening, abusive, hate-related language).
- **Static URL Scanner:** Offline inspection for HTTP vs HTTPS (explicitly noting HTTPS does not guarantee safety), raw IP hosts, URL shorteners, `@` credential tricks, Punycode (`xn--`), risky TLDs, excessive subdomains/hyphens/length, downloadable executables, and brand spoofing.
- **QR Code Scanner:** White quiet-zone Canvas normalization plus 5-pass in-memory `jsQR` + `pngjs`/`jpeg-js` decoding (handles transparent PNGs, cropped screenshots, low-contrast photos, and large images; max 5 MB). Detects UPI payment URIs (`upi://`), URLs, and plain text (running both Scam and Cyberbullying models for text) without visiting links.
- **Screenshot OCR Scanner:** Client-side Canvas preprocessing (border-median dark-mode inversion, smart upscaling, Laplacian conditional blur sharpening, integral-image adaptive B&W thresholding, blank-image detection) + multi-pass `Tesseract.js` OCR (`PSM.SINGLE_BLOCK`, `PSM.AUTO`, `PSM.SPARSE_TEXT` chat-bubble mode, `preserve_interword_spaces`, best-pass selection, artifact cleanup). Supports English, Tamil, or English + Tamil (when language data is available), editable extracted text, real confidence percentage, and mode selector (`Scam & cyberbullying`, `Scam only`, `Cyberbullying only`).
- **Live Dashboard:** Dynamic SQLite aggregates, Recharts risk distribution & category charts, and clickable recent scan records (zero hardcoded mock data).
- **Scan History:** Search, filter by category/risk level, detail modal, delete single record, and clear personal history with inline confirmation.
- **Official Safety Resources (India):** Direct links to [cybercrime.gov.in](https://cybercrime.gov.in/), Helpline `1930`, [cert-in.org.in](https://www.cert-in.org.in/), Cyber Dost tips, and step-by-step victim checklists.

---

## 3. Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide React, Tesseract.js (OCR)
- **Backend:** Node.js 22+, Express 4, Zod validation, `node:crypto` (`scrypt` + `timingSafeEqual`)
- **Database:** SQLite via Node 22 built-in `node:sqlite` (`DatabaseSync`, WAL mode, parameterized queries)
- **Machine Learning:** Hybrid TF-IDF (word 1–2 n-grams + `char_wb` 3–5 n-grams, balanced L2 normalization, OCR noise repair) + 5-fold CV-tuned L2 Linear SVM saved as inspectable JSON artifacts
- **QR Processing:** `jsQR`, `pngjs`, `jpeg-js` (in-memory only)
- **Testing:** Node built-in test runner (`node:test` + `node:assert/strict`) with real generated QR PNGs
- **Companion Python Script:** `python_reference/train_and_evaluate.py` (`pandas`, `scikit-learn`, `joblib`)

---

## 4. Folder Structure

```text
SafeGuard/
├── ml_datasets/
│   ├── scam_messages.csv              # Curated scam & legitimate (OTP/bank/urgent) messages
│   └── cyberbullying_messages.csv     # Curated harmful & benign/constructive messages
├── ml_models/
│   ├── scam_model.json                # Trained Scam TF-IDF + Linear SVM model
│   ├── cyberbullying_model.json       # Trained Cyberbullying TF-IDF + Linear SVM model
│   └── metrics.json                   # Real held-out evaluation metrics & confusion matrices
├── python_reference/
│   ├── train_and_evaluate.py          # Companion Python scikit-learn training script
│   └── requirements.txt
├── scripts/
│   ├── trainModels.ts                 # Deterministic trainer & evaluator
│   └── packageZip.py                  # Clean single-ZIP bundler (stdlib zipfile)
├── server/
│   ├── db.ts                          # SQLite schema & connection
│   ├── auth.ts                        # scrypt auth, sessions, CSRF checks
│   ├── ml/
│   │   ├── vectorizer.ts              # Shared text normalizer, tokenizer & TF-IDF math
│   │   └── engine.ts                  # Unified scam, cyberbullying, URL & QR engine
│   └── routes/
│       ├── authRoutes.ts              # Auth, profile, change-password endpoints
│       └── scanRoutes.ts              # Scanners, dashboard, history, metrics, ZIP export
├── src/
│   ├── assets/images/                 # Local generated architectural imagery
│   ├── components/                    # Layout, RiskBadge, ScanResultCard
│   ├── lib/api.ts                     # Typed API client
│   ├── pages/                         # All 13 views (Landing, Auth, Dashboard, 5 Scanners, History, Profile, Settings, Resources)
│   ├── App.tsx
│   ├── index.css
│   └── types.ts
├── tests/
│   └── safeguard.test.ts              # Automated unit & API integration tests
├── server.ts                          # Express entry point
├── package.json
└── README.md
```

---

## 5. Installation & Running on Windows PowerShell

### Prerequisites
- Node.js **22.x or later** (`node -v`)
- Optional (for ZIP rebuild or companion Python script): Python **3.11+**

### Setup, Train, Test, and Run (Windows PowerShell)

```powershell
# 1. Unzip SafeGuard.zip and enter the project folder
Expand-Archive -Path .\SafeGuard.zip -DestinationPath .\
cd .\SafeGuard

# 2. Install dependencies (100% free & open-source)
npm install

# 3. Train & evaluate local ML models (regenerates ml_models/*.json)
npm run train

# 4. Run the automated test suite
npm test

# 5. Build the frontend bundle (optional check)
npm run build

# 6. Start the full-stack server on http://localhost:3000
npm run dev
```

Open **`http://localhost:3000`** in your browser. No API keys or `.env` secrets are required.

### Optional: Run the Companion Python `scikit-learn` Trainer

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r .\python_reference\requirements.txt
python .\python_reference\train_and_evaluate.py
```

---

## 6. REST API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Server and local model readiness check |
| `GET` | `/api/models/metrics` | Public | Real held-out ML metrics & confusion matrices |
| `POST` | `/api/auth/register` | Public | Create user account (hashed password, duplicate email check) |
| `POST` | `/api/auth/login` | Public | Authenticate user and issue session |
| `POST` | `/api/auth/logout` | Session | Revoke active session |
| `GET` | `/api/auth/me` | Session | Return authenticated user profile |
| `PUT` | `/api/auth/profile` | Auth | Update display name and bio |
| `POST` | `/api/auth/change-password` | Auth | Verify current password, rotate hash, revoke other sessions |
| `POST` | `/api/scan/scam` | Auth | Scam & phishing message detection |
| `POST` | `/api/scan/cyberbullying` | Auth | Binary cyberbullying detection + rule indicators |
| `POST` | `/api/scan/url` | Auth | Offline static URL inspection |
| `POST` | `/api/scan/qr` | Auth | In-memory QR decode + unified URL/UPI/text scan |
| `POST` | `/api/scan/image-text` | Auth | Analyze editable OCR text (`scam` / `cyberbullying` / `both`) |
| `GET` | `/api/dashboard/stats` | Auth | Real SQLite summary, risk distribution & category counts |
| `GET` | `/api/history` | Auth | List scans with `?type=`, `?risk=`, and `?q=` filters |
| `GET` | `/api/history/:id` | Auth | Retrieve single scan belonging to authenticated user |
| `DELETE` | `/api/history/:id` | Auth | Delete single scan belonging to authenticated user |
| `DELETE` | `/api/history` | Auth | Clear all personal scan records |

---

## 7. Real ML Evaluation Metrics

Computed deterministically by `npm run train` (`scripts/trainModels.ts`) on a **stratified 75/25 held-out split** after normalized-text deduplication. TF-IDF vocabulary, IDF weights, and 5-fold cross-validation `lambda` tuning were fit **exclusively on the training split**.

| Model | Unique Rows | Train / Test | 5-Fold CV F1 (λ) | Held-out Accuracy | Precision | Recall | F1-score | Confusion Matrix |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Scam & Phishing** | 192 | 144 / 48 | **94.59%** (`0.003`) | **91.67%** | **85.71%** | **100.00%** | **92.31%** | TN 20 · FP 4 · FN 0 · TP 24 |
| **Cyberbullying** | 180 | 134 / 46 | **95.71%** (`0.006`) | **97.83%** | **95.83%** | **100.00%** | **97.87%** | TN 22 · FP 1 · FN 0 · TP 23 |

**Observed limitations from real held-out errors:**
- Scam false positives can still occur on educational advisories or alerts that quote scam vocabulary (`APK`, `WhatsApp`, `Aadhaar verification`).
- Held-out evaluation sets (48 scam / 46 cyberbullying examples) are still compact, so high test scores do not guarantee equivalent accuracy on unseen real-world slang, regional languages, or heavily distorted images.

---

## 8. Limitations & Future Enhancements

**Limitations:**
- Local curated datasets contain 192 scam and 180 cyberbullying unique rows and are primarily English (with common Indian banking/UPI/SMS phrasing and OCR-corrupted samples).
- Raw Linear SVM signed decision margins are **not** calibrated probabilities and cannot guarantee 100% accuracy.
- URL analysis is strictly static and offline — it cannot detect newly compromised legitimate websites or live redirect chains.
- In-browser Tesseract.js OCR requires downloading language training data on first use when running in a fresh browser session, and heavily blurred/stylized images may still require quick manual edits before scanning.
- SafeGuard never submits police complaints or external reports automatically.

**Future Enhancements:**
- Expand training datasets with larger multilingual public datasets (Hindi, Tamil, Hinglish) and calibrated probability scaling (`Platt scaling`).
- Add optional multi-class cyberbullying classification trained on fine-grained annotated corpora.
- Add offline CSV/JSON export of a user’s personal scan history.
- Add optional rate limiting per IP/account for public deployments.
