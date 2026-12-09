import { NextResponse } from "next/server";
import { getSupabaseAuthContext } from "@/lib/supabase/server";
import type { UnifiedReport } from "@/lib/types";

function csvEsc(val: unknown): string {
  const s = String(val ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

function buildMinimalPdf(lines: string[]): Buffer {
  // Pure-JS valid PDF 1.4 generator with Helvetica font and wrapped text lines
  const safeLines = lines
    .flatMap((l) => {
      const cleaned = l.replace(/[^\x20-\x7E]/g, " ");
      const chunks: string[] = [];
      for (let i = 0; i < cleaned.length; i += 88) {
        chunks.push(cleaned.slice(i, i + 88));
      }
      return chunks.length ? chunks : [""];
    })
    .slice(0, 56);

  const ops = [
    "BT",
    "/F1 10 Tf",
    "50 750 Td",
    "13 TL",
    ...safeLines.map((line) => `(${line.replace(/([()\\])/g, "\\$1")}) Tj T*`),
    "ET",
  ].join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(ops, "utf8")} >>\nstream\n${ops}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefOffset = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; fmt: string }> }
) {
  const { supabase, user } = await getSupabaseAuthContext();
  if (!user) return NextResponse.json({ detail: "Authentication required." }, { status: 401 });

  const { id, fmt } = await context.params;
  const { data: row } = await supabase
    .from("reports")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (!row) return NextResponse.json({ detail: "Report not found." }, { status: 404 });

  const report: UnifiedReport = {
    ...(row.report_payload || {}),
    id: row.id,
    report_code: row.report_code,
    is_saved: row.is_saved,
    created_at: row.created_at,
  };

  const lower = fmt.toLowerCase();

  if (lower === "json") {
    return new NextResponse(JSON.stringify(report, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${report.report_code}.json"`,
      },
    });
  }

  if (lower === "csv") {
    const rows = [
      ["category", "item_type", "verdict_or_score", "passage_or_claim", "source_title", "source_url", "notes"].join(","),
    ];
    for (const m of report.similarity_matches || []) {
      rows.push(
        [
          "similarity",
          m.match_type,
          `${Math.round(m.similarity_score * 100)}%`,
          m.matched_passage,
          m.source_title,
          m.source_url || "",
          m.excluded ? `Excluded: ${m.exclusion_reason}` : "Active match",
        ].map(csvEsc).join(",")
      );
    }
    for (const c of report.claims || []) {
      const top = c.evidence?.[0];
      rows.push(
        [
          "fact_check",
          c.claim_type,
          c.verdict,
          c.claim_text,
          top?.source_title || "",
          top?.source_url || "",
          c.explanation,
        ].map(csvEsc).join(",")
      );
    }
    for (const cit of report.citation_checks || []) {
      rows.push(
        [
          "citation",
          cit.status,
          cit.parsed_year || "",
          cit.raw_citation,
          cit.matched_title || "",
          cit.matched_url || "",
          cit.notes,
        ].map(csvEsc).join(",")
      );
    }
    return new NextResponse(rows.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${report.report_code}.csv"`,
      },
    });
  }

  if (lower === "pdf") {
    const lines = [
      "CheckerAI - Unified Content Integrity Report",
      `Report Code: ${report.report_code} | Date: ${String(report.created_at).slice(0, 19)} UTC`,
      `Document: ${report.title} (${report.word_count} words)`,
      "--------------------------------------------------------------------------------",
      `Text Similarity: ${report.overview.overall_similarity_pct}% (Overlap is not plagiarism)`,
      `AI Writing Indicator: ${report.overview.ai_likelihood_score !== null ? `${Math.round(report.overview.ai_likelihood_score * 100)}%` : "n/a"} (${report.overview.ai_classification})`,
      `Claims Supported: ${report.overview.claims_supported} | Contradicted: ${report.overview.claims_contradicted} | Unverified: ${report.overview.claims_unverified}`,
      `Citation Issues: ${report.overview.citation_issues}`,
      "",
      "SIMILARITY MATCHES:",
      ...(report.similarity_matches.length
        ? report.similarity_matches.slice(0, 8).map(
            (m, i) => `${i + 1}. [${Math.round(m.similarity_score * 100)}% ${m.match_type}] ${m.source_title} - ${m.matched_passage.slice(0, 110)}`
          )
        : ["No overlapping passages matched against indexed sources."]),
      "",
      "FACTUAL CLAIMS:",
      ...(report.claims.length
        ? report.claims.slice(0, 8).map(
            (c, i) => `${i + 1}. [${c.verdict}] ${c.claim_text.slice(0, 120)}`
          )
        : ["No verifiable factual claims extracted."]),
      "",
      "DISCLAIMERS & LIMITATIONS:",
      ...(report.disclaimers || []),
    ];
    const pdfBuf = buildMinimalPdf(lines);
    return new NextResponse(new Uint8Array(pdfBuf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${report.report_code}.pdf"`,
      },
    });
  }

  return NextResponse.json({ detail: "Format must be pdf, json, or csv." }, { status: 400 });
}
