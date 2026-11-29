import { NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/store";
import { errorResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getSettings());
}

export async function PUT(req: Request) {
  try {
    return NextResponse.json(await saveSettings(await req.json()));
  } catch (err) {
    return errorResponse(err);
  }
}
