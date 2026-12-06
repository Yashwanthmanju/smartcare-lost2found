import { useState, useEffect } from "react";

const API = "";


export default function App() {
  const [tab, setTab] = useState("console");
  const [data, setData] = useState({
    stats: { total_patients: 0, active_reports: 0, pending_matches: 0, verified_reunions: 0 },
    matches: [],
    patients: [],
    reports: [],
    audit_logs: [],
  });
  const [banner, setBanner] = useState("");
  const [officerBadge, setOfficerBadge] = useState("BLR-POLICE-402");

  const loadDashboard = async () => {
    const res = await fetch(`${API}/api/dashboard`);
    setData(await res.json());
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleSubmit = async (e, endpoint) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const res = await fetch(`${API}${endpoint}`, { method: "POST", body: formData });
    const result = await res.json();
    setBanner(`${result.message} — Tracking ID: ${result.case_code || result.ref_code}`);
    e.target.reset();
    loadDashboard();
    setTab("console");
  };

  const handleVerify = async (matchId, action) => {
    const fd = new FormData();
    fd.append("action", action);
    fd.append("officer_badge", officerBadge);
    await fetch(`${API}/api/matches/${matchId}/verify`, { method: "POST", body: fd });
    setBanner(action === "CONFIRM" ? "Identity Verified & Unlocked — Audit Hash Recorded" : "Match Marked as False Positive");
    loadDashboard();
  };

  const handleSeedDemo = async () => {
    const res = await fetch(`${API}/api/seed-demo`, { method: "POST" });
    const result = await res.json();
    setBanner(result.message);
    loadDashboard();
  };

  const pendingMatches = data.matches.filter((m) => m.verification_status === "PENDING");
  const verifiedReunions = data.matches.filter((m) => m.verification_status === "CONFIRMED");

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, sans-serif", maxWidth: 1080, margin: "0 auto", padding: 24 }}>
      {/* Top Bar */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px solid #cbd5e1", paddingBottom: 16, marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ margin: 0, color: "#0f172a", fontSize: 28 }}>SmartCare</h1>
            <span style={{ fontSize: 12, fontWeight: 700, background: "#1e40af", color: "#fff", padding: "4px 10px", borderRadius: 99 }}>Team Lost2Found</span>
            <span style={{ fontSize: 12, fontWeight: 600, background: "#e2e8f0", color: "#334155", padding: "4px 10px", borderRadius: 99 }}>Zero-Knowledge Privacy Engine</span>
          </div>
          <p style={{ margin: "4px 0 0", color: "#475569", fontSize: 14 }}>Anonymous Emergency Inpatient & Missing Person Reconciliation System</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => setTab("console")} style={btnStyle(tab === "console")}>Verification Console ({pendingMatches.length})</button>
          <button onClick={() => setTab("verified")} style={btnStyle(tab === "verified")}>Verified Reunions ({verifiedReunions.length})</button>
          <button onClick={() => setTab("hospital")} style={btnStyle(tab === "hospital")}>+ Hospital Intake</button>
          <button onClick={() => setTab("missing")} style={btnStyle(tab === "missing")}>+ Missing Report</button>
          <button onClick={() => setTab("database")} style={btnStyle(tab === "database")}>Stored Records & Audit</button>
        </div>
      </header>

      {/* Live KPI Metrics */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14, marginBottom: 20 }}>
        <StatCard label="Anonymous Inpatients" value={data.stats.total_patients} accent="#2563eb" />
        <StatCard label="Active Missing Reports" value={data.stats.active_reports} accent="#d97706" />
        <StatCard label="Pending Match Alerts" value={data.stats.pending_matches} accent="#7c3aed" />
        <StatCard label="Verified Reunions" value={data.stats.verified_reunions} accent="#16a34a" />
      </div>

      {banner && (
        <div style={{ background: "#dcfce7", border: "1px solid #86efac", color: "#166534", padding: "12px 16px", borderRadius: 8, marginBottom: 16, display: "flex", justifyContent: "space-between" }}>
          <span>{banner}</span>
          <button onClick={() => setBanner("")} style={{ background: "none", border: "none", fontWeight: "bold", cursor: "pointer", color: "#166534" }}>✕</button>
        </div>
      )}

      {/* TAB 1: PENDING VERIFICATION CONSOLE */}
      {tab === "console" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <h2 style={{ margin: 0 }}>Authorized Match Verification Queue</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <label style={{ fontSize: 13, color: "#475569" }}>Verifier ID:</label>
              <input value={officerBadge} onChange={(e) => setOfficerBadge(e.target.value)} style={{ padding: "6px 10px", borderRadius: 6, border: "1px solid #cbd5e1", width: 150 }} />
              <button onClick={handleSeedDemo} style={{ padding: "7px 12px", borderRadius: 6, border: "1px solid #94a3b8", background: "#fff", cursor: "pointer", fontSize: 13 }}>
                Load Bengaluru Demo Cases
              </button>
            </div>
          </div>

          {pendingMatches.length === 0 && (
            <div style={cardStyle}>
              <p style={{ margin: 0, color: "#475569" }}>No unverified match alerts in the queue. Submit a new Hospital Intake / Missing Report or click <strong>Load Bengaluru Demo Cases</strong>.</p>
            </div>
          )}

          {pendingMatches.map((m) => (
            <MatchCard key={m.match_id} m={m} onVerify={handleVerify} />
          ))}
        </div>
      )}

      {/* TAB 2: RECENTLY VERIFIED REUNIONS */}
      {tab === "verified" && (
        <div>
          <h2>Recently Verified & Reunited Cases</h2>
          {verifiedReunions.length === 0 && <p style={{ color: "#64748b" }}>No verified reunions yet. Confirm a match in the Verification Console to archive it here.</p>}
          {verifiedReunions.map((m) => (
            <MatchCard key={m.match_id} m={m} onVerify={handleVerify} />
          ))}
        </div>
      )}

      {/* TAB 3: HOSPITAL INTAKE */}
      {tab === "hospital" && (
        <form onSubmit={(e) => handleSubmit(e, "/api/patients")} style={cardStyle}>
          <h2>Hospital Emergency Intake (Privacy-Preserving)</h2>
          <p style={{ fontSize: 13, color: "#475569", marginTop: -8 }}>Hospital identity and patient photo remain cryptographically masked until an authorized match is verified.</p>
          <div style={gridStyle}>
            <input name="hospital_name" placeholder="Hospital Name (e.g., Victoria Hospital, Bengaluru)" required style={inputStyle} />
            <input name="ward_info" placeholder="Ward / Bed (e.g., Emergency ICU-2)" required style={inputStyle} />
            <input name="est_age" type="number" placeholder="Estimated Age" required style={inputStyle} />
            <select name="gender" style={inputStyle}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Unknown">Unknown</option>
            </select>
            <input name="height_cm" type="number" placeholder="Approx Height (cm)" required style={inputStyle} />
            <input name="distinguishing_marks" placeholder="Distinguishing marks (scars, tattoos, rings)..." style={inputStyle} />
            <input name="clothing_desc" placeholder="Clothing / personal effects found..." style={inputStyle} />
            <div>
              <label style={{ fontSize: 12, color: "#475569" }}>Patient Photo (Auto-Blurred in Queue):</label>
              <input name="photo" type="file" accept="image/*" style={inputStyle} />
            </div>
          </div>
          <button type="submit" style={primaryBtn}>Encrypt & Log Anonymous Inpatient</button>
        </form>
      )}

      {/* TAB 4: MISSING REPORT */}
      {tab === "missing" && (
        <form onSubmit={(e) => handleSubmit(e, "/api/reports")} style={cardStyle}>
          <h2>Register Missing Person Report</h2>
          <div style={gridStyle}>
            <input name="full_name" placeholder="Missing Person Full Name" required style={inputStyle} />
            <input name="age" type="number" placeholder="Age" required style={inputStyle} />
            <select name="gender" style={inputStyle}>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
            <input name="height_cm" type="number" placeholder="Height (cm)" required style={inputStyle} />
            <input name="distinguishing_marks" placeholder="Distinguishing marks (scars, tattoos, birthmarks)..." style={inputStyle} />
            <input name="last_seen_clothing" placeholder="Last seen clothing..." style={inputStyle} />
            <input name="last_seen_location" placeholder="Last seen location (e.g., Majestic, Bengaluru)" required style={inputStyle} />
            <input name="contact_number" placeholder="Family / Police Contact Number" required style={inputStyle} />
            <div>
              <label style={{ fontSize: 12, color: "#475569" }}>Reference Photo:</label>
              <input name="photo" type="file" accept="image/*" style={inputStyle} />
            </div>
          </div>
          <button type="submit" style={primaryBtn}>Submit Missing Report & Run Matcher</button>
        </form>
      )}

      {/* TAB 5: PERSISTENT DATABASE & AUDIT LOG */}
      {tab === "database" && (
        <div style={{ display: "grid", gap: 20 }}>
          <div style={cardStyle}>
            <h3>Immutable Verification & Privacy Audit Ledger (SHA-256)</h3>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#f8fafc", textAlign: "left", borderBottom: "1px solid #cbd5e1" }}>
                  <th style={thStyle}>Timestamp</th>
                  <th style={thStyle}>Event</th>
                  <th style={thStyle}>Reference</th>
                  <th style={thStyle}>Actor</th>
                  <th style={thStyle}>Integrity Hash</th>
                </tr>
              </thead>
              <tbody>
                {data.audit_logs.map((log) => (
                  <tr key={log.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={tdStyle}>{log.created_at}</td>
                    <td style={tdStyle}><strong>{log.action_type}</strong></td>
                    <td style={tdStyle}>{log.entity_ref}</td>
                    <td style={tdStyle}>{log.actor_role}</td>
                    <td style={{ ...tdStyle, fontFamily: "monospace", color: "#2563eb" }}>{log.integrity_hash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            <div style={cardStyle}>
              <h3>Stored Hospital Intakes ({data.patients.length})</h3>
              {data.patients.map((p) => (
                <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid #e2e8f0", fontSize: 13 }}>
                  <strong>{p.case_code}</strong> • ~{p.est_age}y {p.gender} ({p.height_cm}cm) — <span style={{ color: p.status === "VERIFIED" ? "#16a34a" : "#2563eb", fontWeight: 600 }}>{p.status}</span>
                  <div style={{ color: "#64748b", fontSize: 12 }}>Hash: {p.blinded_hash} | Marks: {p.distinguishing_marks || "None"}</div>
                </div>
              ))}
            </div>

            <div style={cardStyle}>
              <h3>Stored Missing Reports ({data.reports.length})</h3>
              {data.reports.map((r) => (
                <div key={r.id} style={{ padding: "8px 0", borderBottom: "1px solid #e2e8f0", fontSize: 13 }}>
                  <strong>{r.ref_code}: {r.full_name}</strong> ({r.age}y {r.gender}) — <span style={{ color: r.status === "FOUND" ? "#16a34a" : "#d97706", fontWeight: 600 }}>{r.status}</span>
                  <div style={{ color: "#64748b", fontSize: 12 }}>Last Seen: {r.last_seen_location}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, accent }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderTop: `4px solid ${accent}`, borderRadius: 8, padding: 14 }}>
      <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>{value}</div>
    </div>
  );
}

function MatchCard({ m, onVerify }) {
  const unlocked = m.verification_status === "CONFIRMED";
  return (
    <div style={{ ...cardStyle, marginBottom: 16, borderLeft: `6px solid ${unlocked ? "#16a34a" : "#2563eb"}` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div>
          <strong style={{ fontSize: 16 }}>Confidence Score: {m.total_score}%</strong>
          <span style={{ marginLeft: 10, fontSize: 13, color: "#475569" }}>(Attributes: {m.attribute_score}% | Visual: {m.visual_score}%)</span>
        </div>
        <span style={{ fontWeight: 700, fontSize: 13, padding: "4px 10px", borderRadius: 99, background: unlocked ? "#dcfce7" : "#fef3c7", color: unlocked ? "#166534" : "#92400e" }}>
          {unlocked ? `VERIFIED BY ${m.verified_by}` : "PENDING AUTHORIZATION"}
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8 }}>
          <h4 style={{ marginTop: 0 }}>Hospital Record ({m.patient.case_code})</h4>
          {m.patient.photo_url && (
            <img
              src={`${API}${m.patient.photo_url}`}
              alt="Patient"
              style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 8, filter: unlocked ? "none" : "blur(14px)", transition: "0.3s", marginBottom: 8 }}
            />
          )}
          <p style={pStyle}><strong>Hospital:</strong> {m.patient.hospital_name}</p>
          <p style={pStyle}><strong>Ward:</strong> {m.patient.ward_info}</p>
          <p style={pStyle}><strong>Demographics:</strong> ~{m.patient.est_age} yrs, {m.patient.gender}, {m.patient.height_cm} cm</p>
          <p style={pStyle}><strong>Marks:</strong> {m.patient.distinguishing_marks}</p>
          <p style={pStyle}><strong>Clothing:</strong> {m.patient.clothing_desc}</p>
        </div>

        <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8 }}>
          <h4 style={{ marginTop: 0 }}>Missing Report ({m.report.ref_code})</h4>
          {m.report.photo_url && (
            <img
              src={`${API}${m.report.photo_url}`}
              alt="Missing Person"
              style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 8, marginBottom: 8 }}
            />
          )}
          <p style={pStyle}><strong>Name:</strong> {m.report.full_name}</p>
          <p style={pStyle}><strong>Last Seen:</strong> {m.report.last_seen_location}</p>
          <p style={pStyle}><strong>Demographics:</strong> {m.report.age} yrs, {m.report.gender}, {m.report.height_cm} cm</p>
          <p style={pStyle}><strong>Marks:</strong> {m.report.distinguishing_marks}</p>
          <p style={pStyle}><strong>Contact:</strong> {m.report.contact_number}</p>
        </div>
      </div>

      {m.verification_status === "PENDING" && (
        <div style={{ marginTop: 14, display: "flex", gap: 10 }}>
          <button onClick={() => onVerify(m.match_id, "CONFIRM")} style={{ ...primaryBtn, background: "#16a34a" }}>
            Authorize & Unlock Identity
          </button>
          <button onClick={() => onVerify(m.match_id, "REJECT")} style={{ ...primaryBtn, background: "#dc2626" }}>
            Reject False Positive
          </button>
        </div>
      )}
    </div>
  );
}

const btnStyle = (active) => ({
  padding: "8px 14px",
  borderRadius: 6,
  border: "1px solid #cbd5e1",
  background: active ? "#0f172a" : "#fff",
  color: active ? "#fff" : "#0f172a",
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 13,
});

const cardStyle = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20, boxShadow: "0 1px 3px rgba(0,0,0,0.06)" };
const gridStyle = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 };
const inputStyle = { padding: 10, borderRadius: 6, border: "1px solid #cbd5e1", width: "100%", boxSizing: "border-box" };
const primaryBtn = { padding: "10px 18px", borderRadius: 6, border: "none", background: "#2563eb", color: "#fff", fontWeight: 600, cursor: "pointer" };
const pStyle = { margin: "4px 0", fontSize: 14 };
const thStyle = { padding: "8px 10px" };
const tdStyle = { padding: "8px 10px" };
