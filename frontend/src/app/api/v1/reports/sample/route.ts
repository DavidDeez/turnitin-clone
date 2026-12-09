import { NextResponse } from "next/server";
import { SAMPLE_REPORT_FALLBACK } from "@/lib/sample-report-fallback";

export async function GET() {
  return NextResponse.json(SAMPLE_REPORT_FALLBACK);
}
