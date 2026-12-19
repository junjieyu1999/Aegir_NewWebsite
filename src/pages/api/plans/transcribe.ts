import type { APIRoute } from "astro";
import OpenAI from "openai";
import { ai, audioExt, caller, json, MAX_AUDIO_BYTES, transcribe } from "~/lib/plansAi";

// Turns a coach's recorded voice note into text (level 1 and up). The audio is held in memory only
// for this request and sent to OpenAI; nothing is saved. The coach then edits the text and tidies it.
export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const who = await caller(request, 1);
  if (who instanceof Response) return who;
  if (!ai()) return json(503, { error: "Voice notes are off (no OPENAI_API_KEY). Type it, or use your keyboard's microphone." });

  const size = Number(request.headers.get("content-length") || 0);
  if (size > MAX_AUDIO_BYTES + 64 * 1024) return json(413, { error: "That recording is too long. Keep it under 3 minutes." });
  let audio: FormDataEntryValue | null;
  try { audio = (await request.formData()).get("audio"); } catch { return json(400, { error: "Bad request." }); }
  if (!(audio instanceof Blob) || !audio.size) return json(400, { error: "No recording came through. Try again." });
  if (audio.size > MAX_AUDIO_BYTES) return json(413, { error: "That recording is too long. Keep it under 3 minutes." });
  if (!audioExt(audio.type || "audio/webm")) return json(415, { error: "This browser recorded in a format we can't read. Use your keyboard's microphone instead." });

  try {
    const text = await transcribe(audio);
    if (!text) return json(200, { text: "", note: "We couldn't hear any words. Try again a bit closer to the phone." });
    return json(200, { text });
  } catch (e) {
    console.error("plans/transcribe:", e);
    const error = e instanceof OpenAI.RateLimitError ? "The voice service is busy. Try again in a minute, or type it."
      : e instanceof OpenAI.APIError ? `Voice service error ${e.status ?? ""}. Type it, or try again.`.replace(/\s+\./, ".")
      : "Could not turn the recording into text. Type it, or try again.";
    return json(502, { error });
  }
};
