import { NextResponse } from "next/server";
import { validateAndParseUpload } from "@/lib/engines/parser";
import {
  runHumanizerEngine,
  type HumanizeIntensity,
  type HumanizeTone,
} from "@/lib/engines/humanizer";
import { runAiDetectionEngine } from "@/lib/engines/ai-detector";

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";
    let text = "";
    let title = "Humanized Document";
    let intensity: HumanizeIntensity = "max";
    let tone: HumanizeTone = "natural";
    let seed = 0;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      const file = fd.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ detail: "Please upload a DOCX, PDF, or TXT file." }, { status: 400 });
      }
      const rawIntensity = String(fd.get("intensity") || "max");
      const rawTone = String(fd.get("tone") || "natural");
      seed = Number(fd.get("seed") || 0) || 0;
      if (["light", "balanced", "deep", "max"].includes(rawIntensity)) intensity = rawIntensity as HumanizeIntensity;
      if (["natural", "academic", "conversational", "journalistic"].includes(rawTone)) tone = rawTone as HumanizeTone;

      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = validateAndParseUpload(file.name, file.type || "application/octet-stream", buf);
      if (!parsed.extractedText || parsed.extractedText.trim().length < 15) {
        return NextResponse.json(
          { detail: "Could not extract readable text from that file. Upload a text-based DOCX, PDF, or TXT file." },
          { status: 400 }
        );
      }
      text = parsed.extractedText;
      title = file.name.replace(/\.[^.]+$/, "") + " (Humanized)";
    } else {
      const body = await request.json();
      text = String(body.text || "").trim();
      title = String(body.title || "Humanized Text").trim();
      if (["light", "balanced", "deep", "max"].includes(body.intensity)) intensity = body.intensity;
      if (["natural", "academic", "conversational", "journalistic"].includes(body.tone)) tone = body.tone;
      seed = Number(body.seed || 0) || 0;
      if (text.length < 15) {
        return NextResponse.json({ detail: "Please enter at least 15 characters to humanize." }, { status: 400 });
      }
    }

    const result = await runHumanizerEngine(text, intensity, tone, seed);
    const beforeAi = runAiDetectionEngine(result.originalText);
    const afterAi = runAiDetectionEngine(result.humanizedText);

    return NextResponse.json({
      title,
      ...result,
      beforeAiScore: beforeAi.document_score,
      afterAiScore: afterAi.document_score,
      beforeBurstiness: beforeAi.signals?.burstiness_cv ?? null,
      afterBurstiness: afterAi.signals?.burstiness_cv ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Humanization failed." },
      { status: 400 }
    );
  }
}
