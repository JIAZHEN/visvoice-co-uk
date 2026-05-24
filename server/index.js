import "dotenv/config";
import bcrypt from "bcryptjs";
import cors from "cors";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import Stripe from "stripe";

const app = express();
const port = process.env.PORT || 8080;
const jwtSecret = process.env.JWT_SECRET || "dev-pronview-secret";
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json());

const sentenceSeeds = [
  {
    id: "daily-1",
    text: "Could you tell me where the nearest station is?",
    category: "daily",
    level: "A2",
    template: { energy: 0.55, pitch: 0.48, pauses: 2, duration: 4.2, stress: [0.2, 0.55, 0.82] }
  },
  {
    id: "business-1",
    text: "Let's schedule a quick follow-up meeting for Thursday.",
    category: "business",
    level: "B1",
    template: { energy: 0.62, pitch: 0.52, pauses: 1, duration: 4.8, stress: [0.18, 0.48, 0.78] }
  },
  {
    id: "interview-1",
    text: "I improved the customer onboarding process in my previous role.",
    category: "interview",
    level: "B2",
    template: { energy: 0.66, pitch: 0.58, pauses: 2, duration: 5.6, stress: [0.15, 0.38, 0.68, 0.86] }
  },
  {
    id: "ielts-1",
    text: "The chart illustrates a steady increase in renewable energy consumption.",
    category: "IELTS",
    level: "C1",
    template: { energy: 0.68, pitch: 0.56, pauses: 2, duration: 6.1, stress: [0.16, 0.42, 0.7, 0.9] }
  }
];

let mongoReady = false;

const userSchema = new mongoose.Schema(
  {
    name: String,
    email: { type: String, unique: true },
    passwordHash: String,
    role: { type: String, default: "user" },
    plan: { type: String, default: "free" }
  },
  { timestamps: true }
);

const sentenceSchema = new mongoose.Schema(
  {
    text: String,
    category: String,
    level: String,
    template: Object
  },
  { timestamps: true }
);

const historySchema = new mongoose.Schema(
  {
    userId: mongoose.Schema.Types.ObjectId,
    sentenceId: String,
    sentenceText: String,
    result: Object,
    waveform: [Number]
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);
const Sentence = mongoose.model("Sentence", sentenceSchema);
const History = mongoose.model("History", historySchema);

const memory = {
  users: [],
  sentences: [...sentenceSeeds],
  history: []
};

async function connectDatabase() {
  if (!process.env.MONGODB_URI) return;

  try {
    await mongoose.connect(process.env.MONGODB_URI);
    mongoReady = true;
    const count = await Sentence.countDocuments();
    if (!count) await Sentence.insertMany(sentenceSeeds);
    console.log("MongoDB connected");
  } catch (error) {
    console.warn("MongoDB unavailable, using in-memory storage:", error.message);
  }
}

function publicUser(user) {
  return {
    id: String(user._id || user.id),
    name: user.name,
    email: user.email,
    role: user.role,
    plan: user.plan
  };
}

function signToken(user) {
  return jwt.sign(publicUser(user), jwtSecret, { expiresIn: "7d" });
}

function auth(required = true) {
  return (req, res, next) => {
    const token = req.headers.authorization?.replace("Bearer ", "");
    if (!token && !required) return next();
    if (!token) return res.status(401).json({ message: "Login required" });

    try {
      req.user = jwt.verify(token, jwtSecret);
      next();
    } catch {
      res.status(401).json({ message: "Invalid session" });
    }
  };
}

function adminOnly(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ message: "Admin access required" });
  next();
}

async function findUserByEmail(email) {
  if (mongoReady) return User.findOne({ email });
  return memory.users.find((user) => user.email === email);
}

async function createUser(payload) {
  if (mongoReady) return User.create(payload);
  const user = { id: randomUUID(), role: "user", plan: "free", ...payload };
  memory.users.push(user);
  return user;
}

async function listSentences() {
  if (mongoReady) return Sentence.find().sort({ category: 1, createdAt: 1 });
  return memory.sentences;
}

async function findSentence(id) {
  if (mongoReady) return Sentence.findById(id);
  return memory.sentences.find((sentence) => sentence.id === id);
}

async function saveSentence(payload) {
  if (mongoReady) return Sentence.create(payload);
  const sentence = { id: randomUUID(), ...payload };
  memory.sentences.push(sentence);
  return sentence;
}

async function saveHistory(payload) {
  if (mongoReady) return History.create(payload);
  const item = { id: randomUUID(), createdAt: new Date().toISOString(), ...payload };
  memory.history.unshift(item);
  return item;
}

async function getHistory(userId) {
  if (mongoReady) return History.find({ userId }).sort({ createdAt: -1 }).limit(20);
  return memory.history.filter((item) => String(item.userId) === String(userId)).slice(0, 20);
}

export function extractAudioFeatures(buffer) {
  const sample = [...buffer.subarray(0, Math.min(buffer.length, 50000))];
  const normalized = sample.map((value) => Math.abs(value - 128) / 128);
  const energy = average(normalized);
  const variance = average(normalized.map((value) => Math.abs(value - energy)));
  const pauses = normalized.filter((value) => value < 0.04).length / Math.max(1, normalized.length);
  const pitch = Math.min(1, variance * 3.8);
  const duration = Math.max(1, buffer.length / 12000);
  const waveform = buildWaveform(normalized, 48);
  const stress = findStressPeaks(waveform);

  return {
    energy: round(energy),
    pitch: round(pitch),
    pauses: Math.round(pauses * 10),
    duration: round(duration),
    stress,
    waveform
  };
}

export function comparePronunciation(features, template) {
  const energyScore = closeness(features.energy, template.energy, 0.45);
  const pitchScore = closeness(features.pitch, template.pitch, 0.45);
  const pauseScore = closeness(features.pauses, template.pauses, 6);
  const durationScore = closeness(features.duration, template.duration, 5);
  const stressScore = compareStress(features.stress, template.stress);
  const overall = Math.round(energyScore * 0.24 + pitchScore * 0.24 + pauseScore * 0.18 + durationScore * 0.14 + stressScore * 0.2);

  return {
    overall,
    waveSimilarity: Math.round((energyScore + durationScore) / 2),
    toneMatch: Math.round((pitchScore + stressScore) / 2),
    issues: detectIssues(features, template),
    metrics: {
      wordStress: stressScore,
      liaison: Math.max(0, 100 - Math.abs(features.pauses - template.pauses) * 18),
      intonation: pitchScore,
      pauseControl: pauseScore
    }
  };
}

export function detectIssues(features, template) {
  const issues = [];
  if (compareStress(features.stress, template.stress) < 68) {
    issues.push({ type: "Wrong word stress", advice: "Emphasise the main content words more clearly." });
  }
  if (features.pauses > template.pauses + 2) {
    issues.push({ type: "Missing liaison", advice: "Connect short function words to the next word more smoothly." });
  }
  if (features.pitch < template.pitch * 0.65) {
    issues.push({ type: "Flat intonation", advice: "Add more pitch movement at the end of phrases." });
  }
  if (features.pauses > template.pauses + 3) {
    issues.push({ type: "Too many pauses", advice: "Practise the sentence in two larger chunks." });
  }
  return issues.length ? issues : [{ type: "Strong match", advice: "Keep the rhythm and repeat once for consistency." }];
}

export function buildWaveform(values, buckets) {
  const size = Math.ceil(values.length / buckets);
  return Array.from({ length: buckets }, (_, index) => round(average(values.slice(index * size, (index + 1) * size))));
}

export function findStressPeaks(waveform) {
  const max = Math.max(...waveform, 0.01);
  return waveform
    .map((value, index) => ({ value, position: round(index / Math.max(1, waveform.length - 1)) }))
    .filter((point) => point.value > max * 0.72)
    .slice(0, 5)
    .map((point) => point.position);
}

export function compareStress(actual, expected) {
  if (!actual.length || !expected.length) return 45;
  const deltas = expected.map((target) => Math.min(...actual.map((point) => Math.abs(point - target))));
  return Math.round(Math.max(0, 100 - average(deltas) * 180));
}

export function closeness(actual, expected, range) {
  return Math.round(Math.max(0, 100 - (Math.abs(actual - expected) / range) * 100));
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, database: mongoReady ? "mongodb" : "memory" });
});

app.post("/api/auth/register", async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ message: "Name, email and password are required" });
  if (await findUserByEmail(email)) return res.status(409).json({ message: "Email already registered" });
  const isFirstUser = mongoReady ? (await User.countDocuments()) === 0 : memory.users.length === 0;

  const user = await createUser({
    name,
    email,
    passwordHash: await bcrypt.hash(password, 10),
    role: isFirstUser || process.env.ADMIN_EMAIL === email ? "admin" : "user",
    plan: "free"
  });

  res.status(201).json({ user: publicUser(user), token: signToken(user) });
});

app.post("/api/auth/login", async (req, res) => {
  const user = await findUserByEmail(req.body.email);
  if (!user || !(await bcrypt.compare(req.body.password || "", user.passwordHash))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }
  res.json({ user: publicUser(user), token: signToken(user) });
});

app.get("/api/sentences", async (req, res) => {
  res.json(await listSentences());
});

app.post("/api/analyze", auth(), upload.single("audio"), async (req, res) => {
  const sentence = await findSentence(req.body.sentenceId);
  if (!sentence) return res.status(404).json({ message: "Sentence not found" });
  if (!req.file) return res.status(400).json({ message: "Audio file is required" });

  const features = extractAudioFeatures(req.file.buffer);
  const comparison = comparePronunciation(features, sentence.template);
  const result = { ...comparison, features, analyzedAt: new Date().toISOString() };

  await saveHistory({
    userId: req.user.id,
    sentenceId: String(sentence._id || sentence.id),
    sentenceText: sentence.text,
    result,
    waveform: features.waveform
  });

  res.json(result);
});

app.get("/api/history", auth(), async (req, res) => {
  res.json(await getHistory(req.user.id));
});

app.post("/api/billing/checkout", auth(), async (req, res) => {
  if (!stripe || !process.env.STRIPE_PRICE_ID) {
    return res.json({ mode: "demo", message: "Stripe is not configured. Add keys in .env to enable checkout." });
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
    success_url: `${process.env.CLIENT_URL || "http://localhost:5173"}?payment=success`,
    cancel_url: `${process.env.CLIENT_URL || "http://localhost:5173"}?payment=cancelled`,
    customer_email: req.user.email,
    metadata: { userId: req.user.id }
  });

  res.json({ url: session.url });
});

app.post("/api/admin/sentences", auth(), adminOnly, async (req, res) => {
  const { text, category, level } = req.body;
  if (!text || !category) return res.status(400).json({ message: "Text and category are required" });

  const sentence = await saveSentence({
    text,
    category,
    level: level || "B1",
    template: req.body.template || { energy: 0.6, pitch: 0.52, pauses: 2, duration: 5, stress: [0.2, 0.55, 0.82] }
  });

  res.status(201).json(sentence);
});

export { app, connectDatabase, memory, sentenceSeeds };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await connectDatabase();
  app.listen(port, () => {
    console.log(`PronView API running on http://localhost:${port}`);
  });
}
