import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  const data = {
    exportedAt: new Date().toISOString(),
    favorites: db().prepare("select * from favorites order by id").all(),
    knownOverrides: db().prepare("select * from knownOverrides").all(),
    settings: db().prepare("select * from settings").all(),
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="yt-vocab-export-${Date.now()}.json"`,
    },
  });
}
