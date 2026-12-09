/**
 * Free-tier Hugging Face Inference API client.
 * Requires only a free HF_API_TOKEN (https://huggingface.co/settings/tokens).
 * Gracefully returns null whenever HF_API_TOKEN is unset or rate-limited — never fabricates scores.
 */

const HF_ROUTER_BASE = "https://router.huggingface.co/hf-inference/models";

export function isHuggingFaceConfigured(): boolean {
  return Boolean(process.env.HF_API_TOKEN);
}

export async function hfClassifyAiText(text: string): Promise<{ score: number; model: string } | null> {
  const token = process.env.HF_API_TOKEN;
  if (!token || !text.trim()) return null;

  const model = process.env.HF_AI_TEXT_MODEL || "openai-community/roberta-base-openai-detector";
  try {
    const r = await fetch(`${HF_ROUTER_BASE}/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inputs: text.slice(0, 1800) }),
      signal: AbortSignal.timeout(7000),
    });
    if (!r.ok) return null;
    const data = await r.json();
    const preds: Array<{ label?: string; score?: number }> = Array.isArray(data?.[0])
      ? data[0]
      : Array.isArray(data)
      ? data
      : [];
    if (!preds.length) return null;

    for (const p of preds) {
      const lbl = String(p.label || "").toLowerCase();
      if (["fake", "ai", "generated", "chatgpt", "machine", "label_1"].some((k) => lbl.includes(k))) {
        return { score: Number(Number(p.score ?? 0.5).toFixed(4)), model };
      }
    }
    const first = preds[0];
    if (first && typeof first.score === "number") {
      return { score: Number((1 - first.score).toFixed(4)), model };
    }
    return null;
  } catch {
    return null;
  }
}

export async function hfComputeEmbeddings(texts: string[]): Promise<number[][] | null> {
  const token = process.env.HF_API_TOKEN;
  if (!token || !texts.length) return null;

  const model = process.env.HF_EMBEDDING_MODEL || "sentence-transformers/all-MiniLM-L6-v2";
  try {
    const r = await fetch(`${HF_ROUTER_BASE}/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: texts.slice(0, 24).map((t) => t.slice(0, 500)),
        options: { wait_for_model: true },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const data = await r.json();
    if (Array.isArray(data) && Array.isArray(data[0]) && typeof data[0][0] === "number") {
      return data as number[][];
    }
    return null;
  } catch {
    return null;
  }
}

export function denseCosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  return magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;
}

export async function hfClassifySyntheticImage(
  imageBytes: Buffer
): Promise<{ score: number; model: string } | null> {
  const token = process.env.HF_API_TOKEN;
  if (!token || !imageBytes.length) return null;

  const model = process.env.HF_IMAGE_AUTH_MODEL || "umm-maybe/AI-image-detector";
  try {
    const r = await fetch(`${HF_ROUTER_BASE}/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(imageBytes),
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) return null;
    const data = await r.json();
    const preds: Array<{ label?: string; score?: number }> = Array.isArray(data) ? data : [];
    for (const p of preds) {
      const lbl = String(p.label || "").toLowerCase();
      if (["artificial", "ai", "fake", "synthetic", "generated"].some((k) => lbl.includes(k))) {
        return { score: Number(Number(p.score ?? 0).toFixed(4)), model };
      }
    }
    return null;
  } catch {
    return null;
  }
}
