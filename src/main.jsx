import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const categories = ["daily", "business", "interview", "IELTS"];

function App() {
  const [sentences, setSentences] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [user, setUser] = useState(() => readStoredUser());
  const [token, setToken] = useState(() => localStorage.getItem("pronview-token") || "");
  const [history, setHistory] = useState([]);
  const [result, setResult] = useState(null);
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [waveform, setWaveform] = useState(Array.from({ length: 48 }, () => 0.08));
  const [message, setMessage] = useState("");
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const animationRef = useRef(null);

  const selected = useMemo(
    () => sentences.find((sentence) => String(sentence._id || sentence.id) === selectedId),
    [sentences, selectedId]
  );

  useEffect(() => {
    fetch("/api/sentences")
      .then((response) => response.json())
      .then((items) => {
        setSentences(items);
        setSelectedId(String(items[0]?._id || items[0]?.id || ""));
      })
      .catch(() => setMessage("Could not load sentences. Is the API running?"));
  }, []);

  useEffect(() => {
    if (!token) return;
    fetch("/api/history", { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => (response.ok ? response.json() : []))
      .then(setHistory)
      .catch(() => {});
  }, [token, result]);

  async function startRecording() {
    setMessage("");
    setResult(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage("Microphone recording is not available in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: "audio/webm" });
        setAudioBlob(blob);
        stream.getTracks().forEach((track) => track.stop());
      };
      recorderRef.current = recorder;
      recorder.start();
      drawLiveWaveform(stream);
      setRecording(true);
    } catch (error) {
      const messageByName = {
        NotAllowedError: "Microphone permission was blocked. Allow microphone access and try again.",
        NotFoundError: "No microphone was found. Connect or enable an input device and try again.",
        NotReadableError: "The microphone is already in use by another app.",
        OverconstrainedError: "The selected microphone does not match the requested audio settings."
      };
      setMessage(messageByName[error.name] || "Could not start microphone recording.");
      setRecording(false);
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    cancelAnimationFrame(animationRef.current);
    setRecording(false);
  }

  function drawLiveWaveform(stream) {
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    const source = audioContext.createMediaStreamSource(stream);
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.fftSize = 128;
    source.connect(analyser);

    const tick = () => {
      analyser.getByteTimeDomainData(data);
      setWaveform(Array.from(data.slice(0, 48), (value) => Math.abs(value - 128) / 128));
      animationRef.current = requestAnimationFrame(tick);
    };
    tick();
  }

  function playStandardVoice() {
    if (!selected) return;
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(selected.text);
    utterance.lang = "en-GB";
    utterance.rate = 0.88;
    speechSynthesis.speak(utterance);
  }

  async function analyze() {
    if (!token) return setMessage("Create an account or login before analysis.");
    if (!audioBlob || !selected) return setMessage("Record your voice first.");

    const formData = new FormData();
    formData.append("sentenceId", selectedId);
    formData.append("audio", audioBlob, "recording.webm");

    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.message || "Analysis failed.");

    setResult(data);
    setWaveform(data.features.waveform);
  }

  function saveSession(nextUser, nextToken) {
    setUser(nextUser);
    setToken(nextToken);
    localStorage.setItem("pronview-user", JSON.stringify(nextUser));
    localStorage.setItem("pronview-token", nextToken);
  }

  function logout() {
    setUser(null);
    setToken("");
    setHistory([]);
    localStorage.removeItem("pronview-user");
    localStorage.removeItem("pronview-token");
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <span className="logo-mark">PV</span>
          <div>
          <p className="eyebrow">Backend Enhanced MVP</p>
          <h1>PronView</h1>
          </div>
        </div>
        <div className="account-chip">
          {user ? (
            <>
              <span>{user.name}</span>
              <strong>{user.plan}</strong>
              <button onClick={logout}>Logout</button>
            </>
          ) : (
            <>
              <span className="live-dot" />
              <span>Guest</span>
            </>
          )}
        </div>
      </header>

      {!user && (
        <div className="auth-banner">
          <AuthPanel user={user} onSession={saveSession} compact />
        </div>
      )}

      <section className="workspace">
        <Panel title="Voice Stage" tone="practice-panel">
          <div className="category-grid">
            {categories.map((category) => (
              <button
                className={selected?.category === category ? "active" : ""}
                key={category}
                onClick={() => {
                  const match = sentences.find((sentence) => sentence.category === category);
                  if (match) setSelectedId(String(match._id || match.id));
                }}
              >
                {category}
              </button>
            ))}
          </div>

          <label className="field sentence-picker">
            <span>Sentence</span>
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
              {sentences.map((sentence) => (
                <option key={sentence._id || sentence.id} value={sentence._id || sentence.id}>
                  {sentence.text}
                </option>
              ))}
            </select>
          </label>

          <div className="sentence-stage">
            <div className="sentence-meta">
              <span>{selected?.category || "daily"}</span>
              <span>{selected?.level || "A2"}</span>
            </div>
            <blockquote>{selected?.text || "Loading sentence library..."}</blockquote>
          </div>

          <div className="toolbar">
            <button onClick={playStandardVoice}>Play standard</button>
            <button className={recording ? "danger" : "primary"} onClick={recording ? stopRecording : startRecording}>
              {recording ? "Stop" : "Record"}
            </button>
            <button disabled={!audioBlob} onClick={analyze}>Analyze</button>
          </div>

          <Waveform values={waveform} label="Your waveform" active={recording} />
          {audioBlob && <audio controls src={URL.createObjectURL(audioBlob)} />}
          {message && <p className="notice">{message}</p>}
        </Panel>

        <Panel title="Signal Report" tone="analysis-panel">
          {result ? (
            <div className="analysis">
              <div className="score">
                <span>{result.overall}</span>
                <p>overall</p>
              </div>
              <Metric label="Wave similarity" value={result.waveSimilarity} />
              <Metric label="Tone match" value={result.toneMatch} />
              <Metric label="Word stress" value={result.metrics.wordStress} />
              <Metric label="Liaison" value={result.metrics.liaison} />
              <Metric label="Intonation" value={result.metrics.intonation} />
              <Metric label="Pause control" value={result.metrics.pauseControl} />
              <div className="issues">
                {result.issues.map((issue) => (
                  <article key={issue.type}>
                    <strong>{issue.type}</strong>
                    <p>{issue.advice}</p>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <span className="empty-ring">00</span>
              <h2>Awaiting signal</h2>
            </div>
          )}
        </Panel>
      </section>

      <section className="lower-grid">
        {user && <AuthPanel user={user} onSession={saveSession} />}
        <HistoryPanel history={history} />
        <BillingPanel token={token} />
        <AdminPanel user={user} token={token} onCreated={(sentence) => setSentences((items) => [...items, sentence])} />
      </section>
    </main>
  );
}

function AuthPanel({ user, onSession, compact = false }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  if (user) return <Panel title="Account"><p className="notice">{user.email}</p></Panel>;

  async function submit(event) {
    event.preventDefault();
    setError("");
    const response = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form)
    });
    const data = await response.json();
    if (!response.ok) return setError(data.message || "Authentication failed.");
    onSession(data.user, data.token);
  }

  return (
    <Panel title={compact ? "Access" : "Account"} tone={compact ? "access-panel" : ""}>
      <div className="tabs">
        <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Login</button>
        <button className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>Register</button>
      </div>
      <form onSubmit={submit}>
        {mode === "register" && <input placeholder="Name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />}
        <input placeholder="Email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <input placeholder="Password" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
        <button className="primary">{mode === "login" ? "Login" : "Create account"}</button>
      </form>
      {error && <p className="notice">{error}</p>}
    </Panel>
  );
}

function HistoryPanel({ history }) {
  return (
    <Panel title="Learning History">
      <div className="history-list">
        {history.length ? history.map((item) => (
          <article key={item._id || item.id}>
            <strong>{item.result?.overall || 0}</strong>
            <p>{item.sentenceText}</p>
          </article>
        )) : <p className="notice">No analysis records yet.</p>}
      </div>
    </Panel>
  );
}

function BillingPanel({ token }) {
  const [message, setMessage] = useState("");

  async function checkout() {
    if (!token) return setMessage("Login before upgrading.");
    const response = await fetch("/api/billing/checkout", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (data.url) window.location.href = data.url;
    setMessage(data.message || "Checkout started.");
  }

  return (
    <Panel title="Membership">
      <p className="notice">Free / Premium</p>
      <button onClick={checkout}>Upgrade with Stripe</button>
      {message && <p className="notice">{message}</p>}
    </Panel>
  );
}

function AdminPanel({ user, token, onCreated }) {
  const [form, setForm] = useState({ text: "", category: "daily", level: "B1" });
  const [message, setMessage] = useState("");
  if (user?.role !== "admin") return <Panel title="Admin"><p className="notice">Locked</p></Panel>;

  async function submit(event) {
    event.preventDefault();
    const response = await fetch("/api/admin/sentences", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(form)
    });
    const data = await response.json();
    if (!response.ok) return setMessage(data.message || "Could not save sentence.");
    onCreated(data);
    setForm({ text: "", category: "daily", level: "B1" });
    setMessage("Sentence added.");
  }

  return (
    <Panel title="Admin">
      <form onSubmit={submit}>
        <input placeholder="Sentence text" value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} />
        <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select>
        <input placeholder="Level" value={form.level} onChange={(event) => setForm({ ...form, level: event.target.value })} />
        <button className="primary">Add sentence</button>
      </form>
      {message && <p className="notice">{message}</p>}
    </Panel>
  );
}

function Panel({ title, children, tone = "" }) {
  return (
    <section className={`panel ${tone}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Metric({ label, value }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <div><i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
      <strong>{Math.round(value)}</strong>
    </div>
  );
}

function Waveform({ values, label, active = false }) {
  return (
    <div className={`wave-wrap ${active ? "is-recording" : ""}`} aria-label={label}>
      {values.map((value, index) => (
        <span key={index} style={{ height: `${Math.max(8, value * 110)}px` }} />
      ))}
    </div>
  );
}

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("pronview-user"));
  } catch {
    return null;
  }
}

createRoot(document.getElementById("root")).render(<App />);
