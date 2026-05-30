export async function transcribeAudio({ buffer, mimetype, filename, targetText, transcriptText }) {
  if (transcriptText?.trim()) {
    return {
      text: transcriptText.trim(),
      source: "override",
      available: true
    };
  }

  if (!process.env.OPENAI_API_KEY) {
    return {
      text: "",
      source: "not_configured",
      available: false,
      message: "Set OPENAI_API_KEY to enable real speech transcription."
    };
  }

  const form = new FormData();
  const blob = new Blob([buffer], { type: mimetype || "audio/webm" });
  form.append("file", blob, filename || "recording.webm");
  form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
  form.append("response_format", "json");
  form.append("prompt", `The learner is reading this exact English sentence: ${targetText}`);

  try {
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
      },
      body: form
    });
    const data = await response.json();

    if (!response.ok) {
      return {
        text: "",
        source: "openai",
        available: false,
        message: data.error?.message || "Transcription failed."
      };
    }

    return {
      text: data.text || "",
      source: "openai",
      available: Boolean(data.text)
    };
  } catch {
    return {
      text: "",
      source: "openai",
      available: false,
      message: "Could not reach transcription service."
    };
  }
}
