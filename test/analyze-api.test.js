import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { app, memory } from "../server/index.js";

let server;
let baseUrl;

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json();
  return { response, body };
}

describe("POST /api/analyze", () => {
  before(async () => {
    memory.users.length = 0;
    memory.history.length = 0;
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  it("serves the full practice ladder from phonics to sentences", async () => {
    const { response, body } = await request("/api/sentences");
    const modes = new Set(body.map((item) => item.mode));

    assert.equal(response.status, 200);
    assert.ok(modes.has("phonics"));
    assert.ok(modes.has("letters"));
    assert.ok(modes.has("words"));
    assert.ok(modes.has("sentences"));
    assert.ok(body.some((item) => item.id === "word-station-1" && item.focus === "STAY-shun"));
  });

  after(async () => {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  it("rejects analysis without a logged-in user", async () => {
    const form = new FormData();
    form.append("sentenceId", "daily-1");
    form.append("audio", new Blob([Buffer.from("audio")], { type: "audio/webm" }), "recording.webm");

    const { response, body } = await request("/api/analyze", {
      method: "POST",
      body: form
    });

    assert.equal(response.status, 401);
    assert.equal(body.message, "Login required");
  });

  it("analyzes an uploaded audio file and stores user history", async () => {
    const email = `audio-${Date.now()}@pronview.test`;
    const register = await request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Audio Tester", email, password: "password123" })
    });

    const form = new FormData();
    form.append("sentenceId", "daily-1");
    form.append("audio", new Blob([Buffer.from(Array.from({ length: 2048 }, (_, index) => index % 255))], { type: "audio/webm" }), "recording.webm");

    const analysis = await request("/api/analyze", {
      method: "POST",
      headers: { Authorization: `Bearer ${register.body.token}` },
      body: form
    });

    assert.equal(analysis.response.status, 200);
    assert.equal(typeof analysis.body.overall, "number");
    assert.equal(analysis.body.features.waveform.length, 48);
    assert.ok(Array.isArray(analysis.body.issues));
    assert.equal(analysis.body.wordAccuracy, null);
    assert.equal(analysis.body.transcription.source, "not_configured");

    const history = await request("/api/history", {
      headers: { Authorization: `Bearer ${register.body.token}` }
    });

    assert.equal(history.response.status, 200);
    assert.equal(history.body.length, 1);
    assert.equal(history.body[0].sentenceId, "daily-1");
    assert.equal(history.body[0].waveform.length, 48);
  });

  it("returns word-level correction when a transcript is available", async () => {
    const email = `words-${Date.now()}@pronview.test`;
    const register = await request("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Word Tester", email, password: "password123" })
    });

    const form = new FormData();
    form.append("sentenceId", "daily-1");
    form.append("transcriptText", "Could you tell where nearest stop is please");
    form.append("audio", new Blob([Buffer.from(Array.from({ length: 2048 }, (_, index) => index % 255))], { type: "audio/webm" }), "recording.webm");

    const analysis = await request("/api/analyze", {
      method: "POST",
      headers: { Authorization: `Bearer ${register.body.token}` },
      body: form
    });

    assert.equal(analysis.response.status, 200);
    assert.equal(analysis.body.transcription.source, "override");
    assert.equal(analysis.body.transcript, "Could you tell where nearest stop is please");
    assert.equal(typeof analysis.body.wordAccuracy, "number");
    assert.ok(analysis.body.wordFeedback.some((item) => item.status === "missing"));
    assert.ok(analysis.body.wordFeedback.some((item) => item.status === "misread"));
    assert.deepEqual(analysis.body.extraWords, ["please"]);
    assert.ok(analysis.body.nextPractice.length > 0);
    assert.ok(analysis.body.phonemeFeedback.some((item) => item.word === "station"));
    assert.ok(analysis.body.phonemeFeedback.some((item) => item.phonemes.length > 0));
  });
});
