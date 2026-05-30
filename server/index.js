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
import {
  buildWaveform,
  closeness,
  comparePronunciation,
  compareStress,
  detectIssues,
  extractAudioFeatures,
  findStressPeaks
} from "./services/audioAnalysis.js";
import { buildPhonemeDiagnosis } from "./services/phonemeDiagnosis.js";
import { transcribeAudio } from "./services/transcription.js";
import { buildCorrectionFeedback } from "./services/wordAlignment.js";

const app = express();
const port = process.env.PORT || 8080;
const jwtSecret = process.env.JWT_SECRET || "dev-pronview-secret";
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json());

const sentenceSeeds = [
  {
    id: "phonic-th-1",
    text: "th",
    category: "phonics",
    mode: "phonics",
    focus: "voiceless /θ/",
    level: "Sound",
    template: { energy: 0.42, pitch: 0.36, pauses: 0, duration: 1, stress: [0.5] }
  },
  {
    id: "phonic-sh-1",
    text: "sh",
    category: "phonics",
    mode: "phonics",
    focus: "sh /ʃ/",
    level: "Sound",
    template: { energy: 0.44, pitch: 0.38, pauses: 0, duration: 1, stress: [0.5] }
  },
  {
    id: "letter-a-1",
    text: "a",
    category: "letters",
    mode: "letters",
    focus: "long A /eɪ/",
    level: "Letter",
    template: { energy: 0.48, pitch: 0.42, pauses: 0, duration: 1.2, stress: [0.45] }
  },
  {
    id: "letter-r-1",
    text: "r",
    category: "letters",
    mode: "letters",
    focus: "English /r/",
    level: "Letter",
    template: { energy: 0.46, pitch: 0.4, pauses: 0, duration: 1.1, stress: [0.5] }
  },
  {
    id: "word-think-1",
    text: "think",
    category: "words",
    mode: "words",
    focus: "/θ/ vs /s/",
    level: "Word",
    template: { energy: 0.52, pitch: 0.44, pauses: 0, duration: 1.3, stress: [0.35, 0.7] }
  },
  {
    id: "word-station-1",
    text: "station",
    category: "words",
    mode: "words",
    focus: "STAY-shun",
    level: "Word",
    template: { energy: 0.58, pitch: 0.48, pauses: 0, duration: 1.5, stress: [0.25, 0.58] }
  },
  {
    id: "daily-1",
    text: "Could you tell me where the nearest station is?",
    category: "daily",
    mode: "sentences",
    focus: "connected speech",
    level: "A2",
    template: { energy: 0.55, pitch: 0.48, pauses: 2, duration: 4.2, stress: [0.2, 0.55, 0.82] }
  },
  {
    id: "business-1",
    text: "Let's schedule a quick follow-up meeting for Thursday.",
    category: "business",
    mode: "sentences",
    focus: "business rhythm",
    level: "B1",
    template: { energy: 0.62, pitch: 0.52, pauses: 1, duration: 4.8, stress: [0.18, 0.48, 0.78] }
  },
  {
    id: "interview-1",
    text: "I improved the customer onboarding process in my previous role.",
    category: "interview",
    mode: "sentences",
    focus: "interview clarity",
    level: "B2",
    template: { energy: 0.66, pitch: 0.58, pauses: 2, duration: 5.6, stress: [0.15, 0.38, 0.68, 0.86] }
  },
  {
    id: "ielts-1",
    text: "The chart illustrates a steady increase in renewable energy consumption.",
    category: "IELTS",
    mode: "sentences",
    focus: "IELTS intonation",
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
    id: { type: String, unique: true, sparse: true },
    text: String,
    category: String,
    mode: String,
    focus: String,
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
    await Promise.all(
      sentenceSeeds.map((sentence) =>
        Sentence.updateOne({ id: sentence.id }, { $setOnInsert: sentence }, { upsert: true })
      )
    );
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
  if (mongoReady) {
    const query = mongoose.Types.ObjectId.isValid(id) ? { $or: [{ _id: id }, { id }] } : { id };
    return Sentence.findOne(query);
  }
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
  const transcription = await transcribeAudio({
    buffer: req.file.buffer,
    mimetype: req.file.mimetype,
    filename: req.file.originalname,
    targetText: sentence.text,
    transcriptText: req.body.transcriptText
  });
  const correction = buildCorrectionFeedback({
    targetText: sentence.text,
    transcriptText: transcription.text,
    features,
    template: sentence.template
  });
  const phonemeFeedback = buildPhonemeDiagnosis({ wordFeedback: correction.wordFeedback });
  const overall = correction.wordAccuracy == null ? comparison.overall : Math.round(comparison.overall * 0.65 + correction.wordAccuracy * 0.35);
  const result = {
    ...comparison,
    ...correction,
    phonemeFeedback,
    overall,
    transcription,
    features,
    analysisVersion: "word-feedback-v1",
    analyzedAt: new Date().toISOString()
  };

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

export {
  app,
  buildWaveform,
  closeness,
  comparePronunciation,
  compareStress,
  connectDatabase,
  detectIssues,
  extractAudioFeatures,
  findStressPeaks,
  memory,
  sentenceSeeds
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await connectDatabase();
  app.listen(port, () => {
    console.log(`PronView API running on http://localhost:${port}`);
  });
}
