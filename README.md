# Vachan — Voice-First Spoken Contracts for Bharat

**Scaler x Wispr Flow · Build for Bharat (Round 2 Prototype)**  
**Theme:** Livelihoods and Small Business

Vachan turns a 30-second face-to-face verbal agreement in India into a **loophole-checked, bilingual, cryptographically sealed Spoken Contract**—with **zero typing**, **studio-quality Neural Indian voices** (zero-key `hi-IN-SwaraNeural` / `hi-IN-MadhurNeural` / `ta-IN-PallaviNeural` / `en-IN-NeerjaNeural` + optional ElevenLabs Multilingual v2), and **zero secret API keys required to run**.

---

## Quick Start (One Command via Docker)

```bash
docker compose up --build
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

- Starts and loads the full working voice-first prototype with **no `.env` file** and **no secret keys**.
- Health check: `GET http://localhost:3000/api/health`
- Config status: `GET http://localhost:3000/api/config`

### Run Without Docker (Local Node.js 20+)

```bash
npm install
npm run serve
```

Then open **[http://localhost:3000](http://localhost:3000)**.

---

## How Vachan Works (6-State Deterministic Voice Machine)

1. **`IDLE`** — Tap the 120px animated Voice Orb once. Vachan greets both parties aloud (*"Vachan taiyaar hai. Dono log apna kaam, rate, aur tareekh boliye."*).
2. **`LISTENING`** — Both parties negotiate naturally aloud in Hindi, Hinglish, Marathi, Tamil, Telugu, Bengali, Kannada, or Indian English (even speaking **two different languages** in the same session). Live waveform and 5 contract slots (*Work Scope, Total ₹, Materials, Advance ₹, Deadline*) populate automatically.
3. **`CLARIFYING` (Loophole Check)** — Vachan inspects missing terms and common informal-trade loopholes (e.g., woodwork without clarifying polish or advance) and asks at most **two short spoken questions** (<12 words each).
4. **`READBACK & EDIT`** — Reads the complete plain-language summary aloud in **each speaker's mother tongue**. Saying `"Badlo"` (*Change*) + a fix updates only that single slot and re-reads only the updated line.
5. **`CONSENT`** — Prompts each speaker individually to give live spoken consent (*"Main [Name], manzoor karta hoon"*) while recording audio clips. If either party disagrees or refuses, Vachan **never seals** and returns to `CLARIFYING`.
6. **`SEALED`** — Computes a real **Web Crypto SHA-256 hash** over the canonical terms, speaker consent hashes, and ISO timestamp; locks the contract read-only in **IndexedDB**; and enables:
   - One-tap **Tamper-Free Integrity Verification**
   - **WhatsApp bilingual contract sharing** (`wa.me`)
   - **UPI milestone advance payment deep link** (`upi://pay`)
   - **Voice playback retrieval** (*"Pichhla contract sunao"*)
   - **Spoken Credit Ledger & Trust Score** inside the Vault drawer

---

## Real-World Indian Error Handling Built In

- **Background Noise Guard (`< 0.70` confidence / `>= 76 dB`):** Live Web Audio API dB meter + 86 dB construction-drill simulator flashes the orb amber and speaks *"Shor bahut hai, phone paas laakar phir boliye."*
- **Heavy Accents & Mixed-Language Code-Switching:** Per-utterance language detection + custom Indian trade glossary (`plai → plywood`, `haardwer → hardware`, `kichan → kitchen`, `byaalis hazaar` / `42k` / `forty-two thousand → ₹42,000`).
- **Low-Confidence Critical Number Guard (`< 0.85`):** Never silently accepts an ambiguous amount; echoes back in words and digits (*"Aapne chaalees hazaar (40,000) kaha ya chaudah hazaar (14,000)?"*).
- **200ms Barge-In & Silence Timeout:** Speaking immediately interrupts TTS; silence prompts once and auto-saves locally.
- **Offline / Weak Network Mode:** Toggle **Offline** in the top bar—Vachan records and queues the contract in IndexedDB, announces aloud, and **automatically SHA-256 seals** when toggled back **Online**.

> **Zero-Mic Testing:** Expand the **"Live Voice Walkthrough & Error Stress-Tests"** drawer below the contract card to run the entire Kitchen Woodwork flow, Bilingual Tamil+Hindi flow, and all 5 error stress tests in seconds even on a device without a microphone.

---

## Project Architecture

```text
vachan/
├── docker-compose.yml              # One-command startup on port 3000:3000
├── Dockerfile                      # Multi-stage Node 20 Alpine build
├── .env.example                    # Optional cloud AI placeholders (not required)
├── server/
│   └── index.js                    # Express server + /api/health & /api/config
├── src/
│   ├── types/vachan.ts             # Canonical SpokenContract JSON schema & types
│   ├── engine/
│   │   ├── indianNumeralParser.ts  # Hindi/Hinglish/English numbers & confusion pairs
│   │   ├── tradeGlossary.ts        # Indian informal-trade phonetic normalizer
│   │   ├── languageDetector.ts     # Per-utterance language detection & 7-lang readback
│   │   ├── contractExtractor.ts    # Slot extractor, loophole detector, "Badlo" patcher
│   │   ├── cryptoSeal.ts           # Web Crypto SHA-256 sealing & tamper verification
│   │   ├── audioEngine.ts          # Web Audio SNR meter, MediaRecorder, 200ms barge-in TTS
│   │   ├── vaultStorage.ts         # Offline IndexedDB vault & Spoken Credit Score
│   │   ├── shareLinks.ts           # WhatsApp (wa.me), UPI (upi://pay), Proof JSON export
│   │   └── demoScenarios.ts        # End-to-end walkthrough & stress-test scenarios
│   ├── components/
│   │   ├── VoiceOrb.tsx            # 120px animated multi-state Voice Orb & waveform
│   │   ├── ContractCard.tsx        # Live 5-field card, loophole & disambiguation guards
│   │   ├── SealedContractCard.tsx  # Bilingual sealed card, audio clips, SHA-256 verifier
│   │   └── VaultDrawer.tsx         # Offline vault & Spoken Trust Score ledger
│   ├── App.tsx                     # Deterministic 6-state voice orchestrator
│   └── index.css                   # Mobile-first dark tactile Bharat UI
├── pitch-deck/
│   ├── vachan-pitch-deck.html      # Editable slide source
│   └── Vachan-Pitch-Deck.pdf       # Text-selectable 7-slide Pitch Deck PDF
└── DEMO_SCRIPT.md                  # 2:45 YouTube demo recording script
```
