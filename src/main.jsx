import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const practiceModes = [
  { id: "phonics", label: "Phonics", description: "Shape one sound" },
  { id: "letters", label: "Letters", description: "Letter-to-sound patterns" },
  { id: "words", label: "Words", description: "Build clean words" },
  { id: "sentences", label: "Sentences", description: "Connect fluent speech" }
];
const categories = ["daily", "business", "interview", "IELTS"];

function App() {
  const [sentences, setSentences] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [practiceMode, setPracticeMode] = useState("phonics");
  const [user, setUser] = useState(() => readStoredUser());
  const [token, setToken] = useState(() => localStorage.getItem("pronview-token") || "");
  const [history, setHistory] = useState([]);
  const [result, setResult] = useState(null);
  const [recording, setRecording] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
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
  const modeItems = useMemo(
    () => sentences.filter((sentence) => (sentence.mode || "sentences") === practiceMode),
    [sentences, practiceMode]
  );

  useEffect(() => {
    fetch("/api/sentences")
      .then((response) => response.json())
      .then((items) => {
        setSentences(items);
        const first = items.find((item) => item.mode === "phonics") || items[0];
        setSelectedId(String(first?._id || first?.id || ""));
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

  function choosePracticeMode(mode) {
    setPracticeMode(mode);
    setResult(null);
    setAudioBlob(null);
    setMessage("");
    const match = sentences.find((sentence) => (sentence.mode || "sentences") === mode);
    if (match) setSelectedId(String(match._id || match.id));
  }

  async function analyze() {
    if (!token) return setMessage("Create an account or login before analysis.");
    if (!audioBlob || !selected) return setMessage("Record your voice first.");

    setAnalyzing(true);
    setMessage("Uploading recording for server analysis...");

    const formData = new FormData();
    formData.append("sentenceId", selectedId);
    formData.append("audio", audioBlob, "recording.webm");

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData
      });
      const data = await parseJsonResponse(response);
      if (!response.ok) {
        setMessage(data.message || "Analysis failed.");
        return;
      }

      setResult(data);
      setWaveform(data.features.waveform);
      setMessage("Analysis complete.");
    } catch {
      setMessage("Could not reach the analysis server. Make sure the backend is running.");
    } finally {
      setAnalyzing(false);
    }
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
            <p className="eyebrow">Pronunciation Intelligence</p>
            <strong>PronView</strong>
          </div>
        </div>
        <nav className="site-nav" aria-label="Primary">
          <a href="#product">Product</a>
          <a href="#studio">Studio</a>
          <a href="#account">Access</a>
        </nav>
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

      <section className="hero-section">
        <img src="/images/pronview-hero.jpg" alt="" />
        <div className="hero-copy">
          <p className="eyebrow">Accent coaching with protected server analysis</p>
          <h1>See your pronunciation. Improve your spoken English.</h1>
          <p>
            PronView guides learners from sounds to letters, words and full sentences, then turns recordings into clear speech feedback.
          </p>
          <div className="hero-actions">
            <a className="button-link primary-link" href="#studio">Open voice studio</a>
            <a className="button-link ghost-link" href="#account">Create account</a>
          </div>
        </div>
        <div className="hero-proof" aria-label="Product highlights">
          <span>Server-side scoring</span>
          <span>Learning history</span>
          <span>Premium-ready</span>
        </div>
      </section>

      <section id="product" className="product-section">
        <div>
          <p className="eyebrow">Built for serious learners</p>
          <h2>Start with one sound. Finish with fluent sentences.</h2>
        </div>
        <div className="product-grid">
          <article>
            <span>01</span>
            <strong>Shape sounds</strong>
            <p>Practise phonics and letter patterns before they become word-level habits.</p>
          </article>
          <article>
            <span>02</span>
            <strong>Build words</strong>
            <p>Move from isolated sounds into target words with stress and phoneme coaching.</p>
          </article>
          <article>
            <span>03</span>
            <strong>Speak sentences</strong>
            <p>Connect rhythm, intonation, pauses and pronunciation into real spoken English.</p>
          </article>
        </div>
      </section>

      {!user && (
        <div id="account" className="auth-banner">
          <AuthPanel user={user} onSession={saveSession} compact />
        </div>
      )}

      <section id="studio" className="workspace">
        <Panel title="Voice Stage" tone="practice-panel">
          <div className="ladder-grid" aria-label="Practice ladder">
            {practiceModes.map((mode) => (
              <button
                className={practiceMode === mode.id ? "active" : ""}
                key={mode.id}
                onClick={() => choosePracticeMode(mode.id)}
              >
                <strong>{mode.label}</strong>
                <span>{mode.description}</span>
              </button>
            ))}
          </div>

          {practiceMode === "sentences" && (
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
          )}

          <label className="field sentence-picker">
            <span>{practiceMode === "sentences" ? "Sentence" : "Target"}</span>
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
              {modeItems.map((sentence) => (
                <option key={sentence._id || sentence.id} value={sentence._id || sentence.id}>
                  {sentence.text}
                </option>
              ))}
            </select>
          </label>

          <div className="sentence-stage">
            <div className="sentence-meta">
              <span>{selected?.mode || "sentences"}</span>
              <span>{selected?.focus || selected?.category || "daily"}</span>
              <span>{selected?.level || "A2"}</span>
            </div>
            <blockquote>{selected?.text || "Loading sentence library..."}</blockquote>
          </div>

          <div className="toolbar">
            <button onClick={playStandardVoice}>Play standard</button>
            <button className={recording ? "danger" : "primary"} onClick={recording ? stopRecording : startRecording}>
              {recording ? "Stop" : "Record"}
            </button>
            <button disabled={!audioBlob || analyzing} onClick={analyze}>{analyzing ? "Analyzing..." : "Analyze"}</button>
          </div>

          {message && <p className="notice status-line">{message}</p>}
          <Waveform values={waveform} label="Your waveform" active={recording} />
          {audioBlob && <audio controls src={URL.createObjectURL(audioBlob)} />}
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
              <CorrectionReport result={result} />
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
              {message && <p>{message}</p>}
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

function CorrectionReport({ result }) {
  return (
    <div className="correction-report">
      <div className="transcript-box">
        <span>Transcript</span>
        <p>{result.transcript || result.transcription?.message || "Set OPENAI_API_KEY for word-level transcription."}</p>
      </div>

      {typeof result.wordAccuracy === "number" && (
        <Metric label="Word accuracy" value={result.wordAccuracy} />
      )}

      {result.pauseFeedback && (
        <article className="coach-card">
          <strong>{result.pauseFeedback.label}</strong>
          <p>{result.pauseFeedback.tip}</p>
        </article>
      )}

      {result.summary && <p className="coach-summary">{result.summary}</p>}

      {result.wordFeedback?.length > 0 && (
        <div className="word-grid">
          {result.wordFeedback.map((item, index) => (
            <article className={`word-card ${item.status}`} key={`${item.word}-${index}`}>
              <span>{item.status}</span>
              <strong>{item.word}</strong>
              {item.heard && item.status !== "correct" && <em>heard: {item.heard}</em>}
              <p>{item.tip}</p>
            </article>
          ))}
        </div>
      )}

      {result.phonemeFeedback?.length > 0 && (
        <div className="phoneme-section">
          <span>Sound diagnosis</span>
          {result.phonemeFeedback.map((word) => (
            <article className="phoneme-word" key={`${word.word}-${word.status}`}>
              <div>
                <strong>{word.word}</strong>
                {word.heard && <em>heard as {word.heard}</em>}
                <p>Stress: {word.stress}</p>
              </div>
              <div className="phoneme-list">
                {word.phonemes.map((phoneme) => (
                  <div className="phoneme-pill" key={`${word.word}-${phoneme.symbol}`}>
                    <b>/{phoneme.symbol}/</b>
                    <small>{phoneme.issue}</small>
                    <p>{phoneme.tip}</p>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {result.extraWords?.length > 0 && (
        <article className="coach-card">
          <strong>Extra words detected</strong>
          <p>{result.extraWords.join(", ")}</p>
        </article>
      )}

      {result.nextPractice?.length > 0 && (
        <article className="coach-card next-practice">
          <strong>Practise next</strong>
          <p>{result.nextPractice.join(" · ")}</p>
        </article>
      )}
    </div>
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

async function parseJsonResponse(response) {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

createRoot(document.getElementById("root")).render(<App />);
