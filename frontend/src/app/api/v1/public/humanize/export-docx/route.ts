import { NextResponse } from "next/server";
import { buildDocxBuffer } from "@/lib/engines/humanizer";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const title = String(body.title || "Humanized Document").trim().slice(0, 180);
    const text = String(body.text || "").trim();
    if (!text) {
      return NextResponse.json({ detail: "No text provided for DOCX export." }, { status: 400 });
    }

    const buf = buildDocxBuffer(title, text);
    const safeName = title.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80) || "humanized";
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${safeName}.docx"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "DOCX export failed." },
      { status: 400 }
    );
  }
}
