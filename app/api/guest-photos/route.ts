import { siteConfig } from "@/content/site"
import { type NextRequest, NextResponse } from "next/server"

// Apps Script: google-apps-script/guest-photos.js
const SCRIPT_URL = process.env.GUEST_PHOTOS_URL || process.env.GUEST_PHOTOS_SCRIPT_URL || siteConfig.googleAPI.guestPhotos || ""
const SECRET = process.env.GUEST_PHOTOS_SECRET || ""

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]
const MAX_BASE64_LENGTH = Math.ceil((6 * 1024 * 1024 * 4) / 3) // ~6 MB decoded

export interface GuestPhoto {
  id: string
  guest: string
  caption: string
  uploadedAt: string
  url: string
}

async function callScript(payload: Record<string, unknown>) {
  if (!SCRIPT_URL || !SECRET) {
    throw new Error("Guest photo wall is not configured yet")
  }
  const res = await fetch(SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, secret: SECRET }),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`Apps Script responded ${res.status}`)
  const data = await res.json()
  if (data?.error) throw new Error(data.error)
  return data
}

// GET: photos that are approved to be shown
export async function GET() {
  try {
    const data = await callScript({ action: "list" })
    const photos: GuestPhoto[] = Array.isArray(data.photos) ? data.photos : []
    return NextResponse.json(
      { photos },
      { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } },
    )
  } catch (error) {
    console.error("Error fetching guest photos:", error)
    return NextResponse.json({ photos: [], error: "Failed to load photos" }, { status: 200 })
  }
}

// POST: upload one photo { guest, caption, mimeType, data (base64, no data: prefix) }
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const guest = typeof body.guest === "string" ? body.guest.trim().slice(0, 60) : ""
    const caption = typeof body.caption === "string" ? body.caption.trim().slice(0, 200) : ""
    const mimeType = typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : ""
    const data = typeof body.data === "string" ? body.data : ""

    if (!guest) return NextResponse.json({ error: "Please enter your name" }, { status: 400 })
    if (!ALLOWED_TYPES.includes(mimeType)) {
      return NextResponse.json({ error: "Only photos can be uploaded" }, { status: 400 })
    }
    if (!data || data.length > MAX_BASE64_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(data)) {
      return NextResponse.json({ error: "Photo is missing or too large" }, { status: 400 })
    }

    const result = await callScript({ action: "upload", guest, caption, mimeType, data })
    return NextResponse.json({ ok: true, id: result.id, status: result.status, url: result.url }, { status: 201 })
  } catch (error) {
    console.error("Error uploading guest photo:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 500 },
    )
  }
}
