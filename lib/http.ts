import { NextResponse } from "next/server";
import { StoreError } from "./store";

export function errorResponse(err: unknown) {
  if (err instanceof StoreError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  console.error(err);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}
