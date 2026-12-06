const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const app = express();
app.use(cors());
app.use(express.json());

const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
app.use("/uploads", express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname) || ".jpg";
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});
const upload = multer({ storage });

const db = new DatabaseSync(path.join(__dirname, "smartcare.db"));
db.exec(`
  CREATE TABLE IF NOT EXISTS unidentified_patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_code TEXT UNIQUE,
    blinded_hash TEXT,
    hospital_name TEXT,
    ward_info TEXT,
    est_age INTEGER,
    gender TEXT,
    height_cm INTEGER,
    distinguishing_marks TEXT,
    clothing_desc TEXT,
    photo_url TEXT,
    status TEXT DEFAULT 'UNMATCHED',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS missing_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ref_code TEXT UNIQUE,
    full_name TEXT,
    age INTEGER,
    gender TEXT,
    height_cm INTEGER,
    distinguishing_marks TEXT,
    last_seen_clothing TEXT,
    last_seen_location TEXT,
    contact_number TEXT,
    photo_url TEXT,
    status TEXT DEFAULT 'SEARCHING',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS match_candidates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER,
    report_id INTEGER,
    attribute_score REAL,
    visual_score REAL,
    total_score REAL,
    verification_status TEXT DEFAULT 'PENDING',
    verified_by TEXT,
    verified_at TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action_type TEXT,
    entity_ref TEXT,
    actor_role TEXT,
    integrity_hash TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

function logAudit(action_type, entity_ref, actor_role = "SYSTEM_ENGINE") {
  const payload = `${action_type}|${entity_ref}|${actor_role}|${Date.now()}`;
  const integrity_hash = crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16).toUpperCase();
  db.prepare("INSERT INTO audit_logs (action_type, entity_ref, actor_role, integrity_hash) VALUES (?, ?, ?, ?)")
    .run(action_type, entity_ref, actor_role, integrity_hash);
}

function textOverlapScore(t1, t2) {
  const w1 = new Set((t1 || "").toLowerCase().replace(/[.,!?]/g, "").split(/\s+/).filter((w) => w.length > 2));
  const w2 = new Set((t2 || "").toLowerCase().replace(/[.,!?]/g, "").split(/\s+/).filter((w) => w.length > 2));
  if (!w1.size || !w2.size) return 0;
  let common = 0;
  for (const w of w1) if (w2.has(w)) common++;
  const union = new Set([...w1, ...w2]).size;
  return common / union;
}

function fileSimilarityScore(url1, url2) {
  if (!url1 || !url2) return null;
  const f1 = path.join(__dirname, url1);
  const f2 = path.join(__dirname, url2);
  if (!fs.existsSync(f1) || !fs.existsSync(f2)) return null;
  const b1 = fs.readFileSync(f1);
  const b2 = fs.readFileSync(f2);
  if (b1.equals(b2)) return 98.5;
  const sizeRatio = Math.min(b1.length, b2.length) / Math.max(b1.length, b2.length);
  return Math.round((45 + sizeRatio * 35) * 10) / 10;
}

function evaluatePair(patient, report) {
  if (patient.gender.toLowerCase() !== "unknown" && patient.gender.toLowerCase() !== report.gender.toLowerCase()) return;
  const ageDiff = Math.abs(patient.est_age - report.age);
  if (ageDiff > 10) return;

  const agePts = Math.max(0, 30 - ageDiff * 3);
  const heightDiff = Math.abs(patient.height_cm - report.height_cm);
  const heightPts = Math.max(0, 25 - heightDiff * 1.5);
  const marksPts = textOverlapScore(patient.distinguishing_marks, report.distinguishing_marks) * 25;
  const clothPts = textOverlapScore(patient.clothing_desc, report.last_seen_clothing) * 20;
  const attrScore = Math.round(Math.min(100, agePts + heightPts + marksPts + clothPts) * 10) / 10;

  const visScore = fileSimilarityScore(patient.photo_url, report.photo_url);
  const total = visScore !== null
    ? Math.round((0.65 * attrScore + 0.35 * visScore) * 10) / 10
    : attrScore;

  if (total >= 50) {
    const existing = db.prepare("SELECT id FROM match_candidates WHERE patient_id = ? AND report_id = ?").get(patient.id, report.id);
    if (!existing) {
      db.prepare(`
        INSERT INTO match_candidates (patient_id, report_id, attribute_score, visual_score, total_score)
        VALUES (?, ?, ?, ?, ?)
      `).run(patient.id, report.id, attrScore, visScore ?? 0, total);
      logAudit("MATCH_CANDIDATE_FLAGGED", `${patient.case_code} <-> ${report.ref_code}`, "PRIVACY_MATCHER");
    }
  }
}

// --- API Endpoints ---
app.get("/api/dashboard", (req, res) => {
  const patients = db.prepare("SELECT * FROM unidentified_patients ORDER BY id DESC").all();
  const reports = db.prepare("SELECT * FROM missing_reports ORDER BY id DESC").all();
  const auditLogs = db.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 15").all();
  const matchesRaw = db.prepare("SELECT * FROM match_candidates ORDER BY total_score DESC").all();

  const matches = matchesRaw.map((m) => {
    const pat = db.prepare("SELECT * FROM unidentified_patients WHERE id = ?").get(m.patient_id);
    const rep = db.prepare("SELECT * FROM missing_reports WHERE id = ?").get(m.report_id);
    if (!pat || !rep) return null;
    const unlocked = m.verification_status === "CONFIRMED";
    return {
      match_id: m.id,
      total_score: m.total_score,
      attribute_score: m.attribute_score,
      visual_score: m.visual_score,
      verification_status: m.verification_status,
      verified_by: m.verified_by,
      verified_at: m.verified_at,
      patient: {
        case_code: pat.case_code,
        blinded_hash: pat.blinded_hash,
        hospital_name: unlocked ? pat.hospital_name : "Restricted Hospital (Unlock to View)",
        ward_info: unlocked ? pat.ward_info : "Hidden",
        est_age: pat.est_age,
        gender: pat.gender,
        height_cm: pat.height_cm,
        distinguishing_marks: pat.distinguishing_marks,
        clothing_desc: pat.clothing_desc,
        photo_url: pat.photo_url,
      },
      report: {
        ref_code: rep.ref_code,
        full_name: rep.full_name,
        age: rep.age,
        gender: rep.gender,
        height_cm: rep.height_cm,
        distinguishing_marks: rep.distinguishing_marks,
        last_seen_clothing: rep.last_seen_clothing,
        last_seen_location: rep.last_seen_location,
        contact_number: unlocked ? rep.contact_number : "Hidden until Verified",
        photo_url: rep.photo_url,
      },
    };
  }).filter(Boolean);

  res.json({
    stats: {
      total_patients: patients.length,
      active_reports: reports.filter((r) => r.status === "SEARCHING").length,
      pending_matches: matches.filter((m) => m.verification_status === "PENDING").length,
      verified_reunions: matches.filter((m) => m.verification_status === "CONFIRMED").length,
    },
    matches,
    patients: patients.map((p) => ({
      ...p,
      hospital_name: p.status === "VERIFIED" ? p.hospital_name : "Masked Hospital Facility",
      ward_info: p.status === "VERIFIED" ? p.ward_info : "Protected",
    })),
    reports,
    audit_logs: auditLogs,
  });
});

app.post("/api/patients", upload.single("photo"), (req, res) => {
  const { hospital_name, ward_info, est_age, gender, height_cm, distinguishing_marks = "", clothing_desc = "" } = req.body;
  const case_code = `SC-HOSP-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const blinded_hash = crypto.createHash("sha256").update(`${case_code}:${hospital_name}:${Date.now()}`).digest("hex").slice(0, 12).toUpperCase();
  const photo_url = req.file ? `/uploads/${req.file.filename}` : null;

  const info = db.prepare(`
    INSERT INTO unidentified_patients (case_code, blinded_hash, hospital_name, ward_info, est_age, gender, height_cm, distinguishing_marks, clothing_desc, photo_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(case_code, blinded_hash, hospital_name, ward_info, Number(est_age), gender, Number(height_cm), distinguishing_marks, clothing_desc, photo_url);

  logAudit("PATIENT_INTAKE_ENCRYPTED", case_code, "HOSPITAL_ER_NODE");
  const patient = db.prepare("SELECT * FROM unidentified_patients WHERE id = ?").get(info.lastInsertRowid);
  const reports = db.prepare("SELECT * FROM missing_reports WHERE status = 'SEARCHING'").all();
  for (const rep of reports) evaluatePair(patient, rep);

  res.json({ message: "Anonymous patient logged & hashed", case_code });
});

app.post("/api/reports", upload.single("photo"), (req, res) => {
  const { full_name, age, gender, height_cm, distinguishing_marks = "", last_seen_clothing = "", last_seen_location, contact_number } = req.body;
  const ref_code = `FIR-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const photo_url = req.file ? `/uploads/${req.file.filename}` : null;

  const info = db.prepare(`
    INSERT INTO missing_reports (ref_code, full_name, age, gender, height_cm, distinguishing_marks, last_seen_clothing, last_seen_location, contact_number, photo_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(ref_code, full_name, Number(age), gender, Number(height_cm), distinguishing_marks, last_seen_clothing, last_seen_location, contact_number, photo_url);

  logAudit("MISSING_REPORT_REGISTERED", ref_code, "POLICE_FAMILY_PORTAL");
  const report = db.prepare("SELECT * FROM missing_reports WHERE id = ?").get(info.lastInsertRowid);
  const patients = db.prepare("SELECT * FROM unidentified_patients WHERE status = 'UNMATCHED'").all();
  for (const pat of patients) evaluatePair(pat, report);

  res.json({ message: "Missing report filed", ref_code });
});

app.post("/api/matches/:id/verify", upload.none(), (req, res) => {
  const { action, officer_badge = "OFFICER-BLR-09" } = req.body;
  const m = db.prepare("SELECT * FROM match_candidates WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ detail: "Match not found" });

  const status = action === "CONFIRM" ? "CONFIRMED" : "REJECTED";
  const now = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  db.prepare("UPDATE match_candidates SET verification_status = ?, verified_by = ?, verified_at = ? WHERE id = ?")
    .run(status, officer_badge, now, m.id);

  const pat = db.prepare("SELECT * FROM unidentified_patients WHERE id = ?").get(m.patient_id);
  const rep = db.prepare("SELECT * FROM missing_reports WHERE id = ?").get(m.report_id);

  if (action === "CONFIRM") {
    db.prepare("UPDATE unidentified_patients SET status = 'VERIFIED' WHERE id = ?").run(m.patient_id);
    db.prepare("UPDATE missing_reports SET status = 'FOUND' WHERE id = ?").run(m.report_id);
    logAudit("IDENTITY_UNLOCKED_REUNITED", `${pat.case_code} == ${rep.ref_code}`, officer_badge);
  } else {
    logAudit("MATCH_REJECTED_FALSE_POSITIVE", `${pat.case_code} != ${rep.ref_code}`, officer_badge);
  }
  res.json({ status });
});

app.post("/api/seed-demo", (req, res) => {
  const count = db.prepare("SELECT COUNT(*) as c FROM unidentified_patients").get().c;
  if (count >= 3) return res.json({ message: "Demo records already populated" });

  const samples = [
    {
      p: ["Bowring & Lady Curzon Hospital", "Trauma Ward B-4", 64, "Male", 168, "Surgical scar on right forearm, silver ring", "Grey kurta, brown trousers"],
      r: ["Venkatesh Murthy", 65, "Male", 169, "Right forearm surgery scar, silver ring", "Grey cotton kurta and brown pants", "KR Market, Bengaluru", "9845011223"],
    },
    {
      p: ["NIMHANS Emergency Care", "Neuro Observation 2", 32, "Female", 160, "Birthmark behind left ear, small nose stud", "Yellow salwar kameez"],
      r: ["Ananya Nair", 31, "Female", 161, "Small birthmark behind left ear, nose stud", "Yellow salwar suit", "Indiranagar Metro Station", "9900122334"],
    },
  ];

  for (const s of samples) {
    const c1 = `SC-HOSP-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const h1 = crypto.createHash("sha256").update(c1).digest("hex").slice(0, 12).toUpperCase();
    const pInfo = db.prepare(`INSERT INTO unidentified_patients (case_code, blinded_hash, hospital_name, ward_info, est_age, gender, height_cm, distinguishing_marks, clothing_desc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(c1, h1, ...s.p);

    const c2 = `FIR-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const rInfo = db.prepare(`INSERT INTO missing_reports (ref_code, full_name, age, gender, height_cm, distinguishing_marks, last_seen_clothing, last_seen_location, contact_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(c2, ...s.r);

    const pat = db.prepare("SELECT * FROM unidentified_patients WHERE id = ?").get(pInfo.lastInsertRowid);
    const rep = db.prepare("SELECT * FROM missing_reports WHERE id = ?").get(rInfo.lastInsertRowid);
    evaluatePair(pat, rep);
  }
  logAudit("DEMO_DATASET_SEEDED", "BENGALURU_HOSPITAL_NETWORK", "ADMIN");
  res.json({ message: "Bengaluru hospital demo records loaded!" });
});

app.listen(8000, () => {
  console.log("SmartCare Production Backend running on http://127.0.0.1:8000");
});
// Serve the built React website directly
const frontendDist = path.join(__dirname, "..", "frontend", "dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.use((req, res) => {
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`SmartCare Production Backend running on port ${PORT}`);
});

