"use client"

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react"
import { motion, AnimatePresence } from "motion/react"
import localFont from "next/font/local"
import { Camera, ImagePlus, Loader2, X, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react"
import { cinzel } from "@/lib/fonts"
import { useToast } from "@/hooks/use-toast"
import { useSiteConfig } from "@/hooks/use-site-config"
import { SectionCornerDecorations } from "@/components/section-corner-decorations"
import { layeredSectionTitleSize, sectionType } from "@/lib/section-typography"

const theSeasons = localFont({
  src: "../../Font/Fontspring-DEMO-theseasons-reg.otf",
  display: "swap",
  variable: "--font-the-seasons",
})

const aboveTheBeyond = localFont({
  src: "../../Font/above-the-beyond-script.otf",
  display: "swap",
  variable: "--font-above-beyond",
})

const palette = {
  body: "var(--color-welcome-text)",
  heading: "var(--color-welcome-navy)",
  label: "var(--color-welcome-heading)",
  accent: "var(--color-welcome-green)",
} as const

const dividerLineStyle = {
  background:
    "linear-gradient(to right, transparent, color-mix(in srgb, var(--color-motif-deep) 38%, transparent), transparent)",
} as const

const cardContainerStyle = {
  background: "var(--color-welcome-bg)",
  borderColor: "color-mix(in srgb, var(--color-motif-deep) 14%, transparent)",
  boxShadow:
    "0 8px 28px color-mix(in srgb, var(--color-motif-deep) 7%, transparent), inset 0 1px 0 color-mix(in srgb, white 70%, transparent)",
} as const

const MAX_FILES = 10
const MAX_DIMENSION = 1800
const JPEG_QUALITY = 0.82
const MAX_RAW_BYTES = 3 * 1024 * 1024 // keeps request under Vercel's 4.5 MB body limit; files we can't re-encode (gif, heic) are sent as-is up to this size
const REFRESH_MS = 30_000

interface GuestPhoto {
  id: string
  guest: string
  caption: string
  uploadedAt: string
  url: string
}

interface PendingFile {
  key: string
  file: File
  preview: string
}

/* ───────── helpers ───────── */

function readAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "")
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error("Unable to read this photo"))
    }
    img.src = url
  })
}

/** Resizes and re-encodes to JPEG so uploads stay small and fast on event Wi-Fi / mobile data. */
async function preparePhoto(file: File): Promise<{ mimeType: string; data: string }> {
  if (file.type !== "image/gif") {
    try {
      const img = await loadImage(file)
      const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.round(img.naturalWidth * scale)
      const h = Math.round(img.naturalHeight * scale)
      const canvas = document.createElement("canvas")
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.fillStyle = "#fff"
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", JPEG_QUALITY))
        if (blob) return { mimeType: "image/jpeg", data: await readAsBase64(blob) }
      }
    } catch {
      // fall through to raw upload (e.g. HEIC on browsers that can't decode it)
    }
  }
  if (file.size > MAX_RAW_BYTES) throw new Error("This photo is too large to upload")
  const mimeType = file.type || (/\.heif$/i.test(file.name) ? "image/heif" : /\.heic$/i.test(file.name) ? "image/heic" : "image/jpeg")
  return { mimeType, data: await readAsBase64(file) }
}

function timeAgo(iso: string) {
  const t = new Date(iso).getTime()
  if (!t) return ""
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

/* ───────── pieces ───────── */

function SectionDivider() {
  return (
    <div className="flex items-center justify-center gap-1.5">
      <span className="h-px w-6 sm:w-10" style={dividerLineStyle} />
      <span
        className="h-0.5 w-0.5 rounded-full sm:h-1 sm:w-1"
        style={{ backgroundColor: palette.accent }}
        aria-hidden
      />
      <span className="h-px w-6 sm:w-10" style={dividerLineStyle} />
    </div>
  )
}

function PhotoWallTitle() {
  return (
    <h2
      className="welcome-title-lockup relative mx-auto w-full max-w-full text-center"
      style={
        {
          "--title-size": layeredSectionTitleSize.main,
          "--script-size": layeredSectionTitleSize.script,
          "--script-overlap": layeredSectionTitleSize.overlap,
        } as CSSProperties
      }
    >
      <span
        className={`${theSeasons.className} block uppercase leading-[0.78] tracking-[0.08em] min-[400px]:tracking-[0.11em] sm:tracking-[0.13em] md:tracking-[0.14em]`}
        style={{ fontSize: "var(--title-size)", color: palette.heading }}
      >
        Guest Photo Wall
      </span>
      <span
        aria-hidden
        className={`${aboveTheBeyond.className} relative z-10 mx-auto block w-fit max-w-full px-1 leading-[0.88] sm:leading-[0.9]`}
        style={{
          marginTop: "var(--script-overlap)",
          fontSize: "var(--script-size)",
          color: palette.accent,
          textShadow:
            "0 1px 0 color-mix(in srgb, var(--color-welcome-bg) 95%, white), 0 0 10px color-mix(in srgb, var(--color-welcome-bg) 65%, white)",
        }}
      >
        Moments through your eyes
      </span>
      <span className="sr-only">Moments through your eyes</span>
    </h2>
  )
}

const fieldBorder = "color-mix(in srgb, var(--color-motif-deep) 22%, transparent)"

function UploadForm({ onUploaded }: { onUploaded: () => void }) {
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState("")
  const [caption, setCaption] = useState("")
  const [files, setFiles] = useState<PendingFile[]>([])
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })

  // remember the guest's name between uploads
  useEffect(() => {
    const saved = localStorage.getItem("guestPhotoName")
    if (saved) setName(saved)
  }, [])

  // free preview URLs when the section unmounts
  const filesRef = useRef<PendingFile[]>([])
  filesRef.current = files
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.preview)), [])

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const images = Array.from(list).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name))
    if (images.length < list.length) {
      toast({ title: "Photos only", description: "Videos and other files were skipped.", duration: 3000 })
    }
    setFiles((prev) => {
      const room = MAX_FILES - prev.length
      if (images.length > room) {
        toast({ title: `Up to ${MAX_FILES} photos at a time`, duration: 3000 })
      }
      return [
        ...prev,
        ...images.slice(0, Math.max(0, room)).map((file) => ({
          key: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
          file,
          preview: URL.createObjectURL(file),
        })),
      ]
    })
  }

  const removeFile = (key: string) =>
    setFiles((prev) => {
      prev.filter((f) => f.key === key).forEach((f) => URL.revokeObjectURL(f.preview))
      return prev.filter((f) => f.key !== key)
    })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const guest = name.trim()
    if (!guest) {
      toast({ title: "Please enter your name", variant: "destructive", duration: 3000 })
      return
    }
    if (files.length === 0) {
      toast({ title: "Choose at least one photo", variant: "destructive", duration: 3000 })
      return
    }

    localStorage.setItem("guestPhotoName", guest)
    setUploading(true)
    setProgress({ done: 0, total: files.length })

    const failed: PendingFile[] = []
    for (let i = 0; i < files.length; i++) {
      const item = files[i]
      try {
        const { mimeType, data } = await preparePhoto(item.file)
        const res = await fetch("/api/guest-photos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guest, caption: caption.trim(), mimeType, data }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.error || "Upload failed")
      } catch (err) {
        console.error("Photo upload failed:", err)
        failed.push(item)
      }
      setProgress({ done: i + 1, total: files.length })
    }

    const sent = files.length - failed.length
    if (sent > 0) {
      toast({
        title: sent === 1 ? "Photo shared!" : `${sent} photos shared!`,
        description: "Thank you for capturing the moment.",
        duration: 3000,
      })
      setCaption("")
      onUploaded()
    }
    if (failed.length > 0) {
      toast({
        title: `${failed.length} photo${failed.length > 1 ? "s" : ""} didn't upload`,
        description: "Please check your connection and try again.",
        variant: "destructive",
        duration: 4000,
      })
    }
    files.filter((f) => !failed.includes(f)).forEach((f) => URL.revokeObjectURL(f.preview))
    setFiles(failed)
    setUploading(false)
  }

  const inputClass = `w-full rounded-xl border-2 bg-white/80 px-3 py-2 ${sectionType.text} shadow-sm outline-none transition-all duration-300 placeholder:italic placeholder:text-gray-400 focus:shadow-lg sm:px-4 sm:py-2.5`

  return (
    <form onSubmit={handleSubmit} className="mx-auto flex w-full max-w-md flex-col gap-3 sm:gap-4">
      <div>
        <label className={`${cinzel.className} mb-1.5 block font-semibold uppercase tracking-[0.16em] ${sectionType.label}`} style={{ color: palette.label }}>
          Your name
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          placeholder="e.g. Tita Maria"
          className={inputClass}
          style={{ borderColor: fieldBorder, color: palette.body }}
          disabled={uploading}
        />
      </div>

      <div>
        <label className={`${cinzel.className} mb-1.5 block font-semibold uppercase tracking-[0.16em] ${sectionType.label}`} style={{ color: palette.label }}>
          Caption <span className="normal-case tracking-normal opacity-70">(optional)</span>
        </label>
        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={200}
          placeholder="Say something about this moment"
          className={inputClass}
          style={{ borderColor: fieldBorder, color: palette.body }}
          disabled={uploading}
        />
      </div>

      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = "" }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = "" }} />

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          disabled={uploading || files.length >= MAX_FILES}
          className={`${cinzel.className} flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-4 font-semibold uppercase tracking-[0.14em] transition-all hover:-translate-y-0.5 hover:shadow-md disabled:opacity-50 ${sectionType.label}`}
          style={{ borderColor: fieldBorder, color: palette.heading, background: "rgba(255,255,255,0.6)" }}
        >
          <Camera className="h-4 w-4 sm:h-5 sm:w-5" /> Take photo
        </button>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || files.length >= MAX_FILES}
          className={`${cinzel.className} flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 py-4 font-semibold uppercase tracking-[0.14em] transition-all hover:-translate-y-0.5 hover:shadow-md disabled:opacity-50 ${sectionType.label}`}
          style={{ borderColor: fieldBorder, color: palette.heading, background: "rgba(255,255,255,0.6)" }}
        >
          <ImagePlus className="h-4 w-4 sm:h-5 sm:w-5" /> From gallery
        </button>
      </div>

      {files.length > 0 && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
          {files.map((f) => (
            <div key={f.key} className="relative aspect-square overflow-hidden rounded-lg border" style={{ borderColor: fieldBorder }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.preview} alt="" className="h-full w-full object-cover" />
              {!uploading && (
                <button
                  type="button"
                  onClick={() => removeFile(f.key)}
                  aria-label="Remove photo"
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <button
        type="submit"
        disabled={uploading || files.length === 0}
        className={`${cinzel.className} mt-1 inline-flex items-center justify-center gap-2 rounded-sm border px-5 py-3 font-semibold uppercase tracking-[0.2em] shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 ${sectionType.label}`}
        style={{
          backgroundColor: "var(--color-welcome-green)",
          borderColor: "color-mix(in srgb, var(--color-welcome-navy) 35%, transparent)",
          color: "var(--color-welcome-bg)",
        }}
      >
        {uploading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Uploading {progress.done}/{progress.total}
          </>
        ) : (
          <>Share {files.length > 0 ? `${files.length} ` : ""}photo{files.length === 1 ? "" : "s"}</>
        )}
      </button>
    </form>
  )
}

function Lightbox({
  photos,
  index,
  onClose,
  onIndex,
}: {
  photos: GuestPhoto[]
  index: number
  onClose: () => void
  onIndex: (i: number) => void
}) {
  const photo = photos[index]
  const prev = useCallback(() => onIndex((index - 1 + photos.length) % photos.length), [index, photos.length, onIndex])
  const next = useCallback(() => onIndex((index + 1) % photos.length), [index, photos.length, onIndex])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
      if (e.key === "ArrowLeft") prev()
      if (e.key === "ArrowRight") next()
    }
    window.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [onClose, prev, next])

  if (!photo) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 rounded-full bg-white/10 p-2 text-white hover:bg-white/20">
        <X className="h-5 w-5" />
      </button>
      {photos.length > 1 && (
        <>
          <button
            onClick={(e) => { e.stopPropagation(); prev() }}
            aria-label="Previous photo"
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 sm:left-4"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); next() }}
            aria-label="Next photo"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 sm:right-4"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </>
      )}
      <figure className="flex max-h-full max-w-4xl flex-col items-center" onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.url} alt={photo.caption || `Photo by ${photo.guest}`} className="max-h-[78vh] w-auto rounded-md object-contain" referrerPolicy="no-referrer" />
        <figcaption className="mt-3 text-center text-white">
          {photo.caption && <p className={`font-goudy-italic ${sectionType.text}`}>“{photo.caption}”</p>}
          <p className={`${cinzel.className} mt-1 uppercase tracking-[0.18em] text-white/70 ${sectionType.label}`}>
            {photo.guest} · {timeAgo(photo.uploadedAt)}
          </p>
        </figcaption>
      </figure>
    </motion.div>
  )
}

/* ───────── section ───────── */

export function GuestPhotoWall() {
  const siteConfig = useSiteConfig()
  const { brideNickname, groomNickname } = siteConfig.couple
  const coupleDisplayName = `${groomNickname} & ${brideNickname}`

  const [photos, setPhotos] = useState<GuestPhoto[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [visibleCount, setVisibleCount] = useState(12)
  const [lightbox, setLightbox] = useState<number | null>(null)

  const fetchPhotos = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true)
    try {
      const res = await fetch("/api/guest-photos", { cache: "no-store" })
      const data = await res.json()
      if (Array.isArray(data.photos)) setPhotos(data.photos)
    } catch (err) {
      console.error("Failed to load guest photos:", err)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  // initial load + gentle live refresh while the tab is visible
  useEffect(() => {
    fetchPhotos()
    const id = setInterval(() => {
      if (document.visibilityState === "visible") fetchPhotos()
    }, REFRESH_MS)
    return () => clearInterval(id)
  }, [fetchPhotos])

  const shown = photos.slice(0, visibleCount)

  return (
    <section
      id="guest-photos"
      className={`${theSeasons.variable} ${aboveTheBeyond.variable} relative px-3 py-5 sm:px-5 sm:py-7 md:px-6 md:py-9`}
    >
      <div className="relative mx-auto flex w-full max-w-xl flex-col gap-5 sm:max-w-2xl sm:gap-6 md:max-w-4xl md:gap-7">
        {/* Header + upload form */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.65, ease: [0.22, 0.61, 0.36, 1] }}
          className="relative mx-auto w-full min-w-0 max-w-2xl overflow-visible rounded-lg border px-4 pt-6 pb-10 @container/photos sm:rounded-xl sm:px-7 sm:pt-7 sm:pb-12 md:rounded-2xl md:px-8 md:pt-8"
          style={cardContainerStyle}
        >
          <SectionCornerDecorations size="card" />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-5 top-0 h-px sm:inset-x-8"
            style={{ background: "linear-gradient(to right, transparent, var(--color-motif-yellow), transparent)" }}
          />

          <div className="relative mb-6 text-center sm:mb-8">
            <div className="mx-auto mb-4 sm:mb-5">
              <SectionDivider />
            </div>
            <PhotoWallTitle />
            <p
              className={`font-goudy-italic mx-auto mt-4 max-w-2xl px-2 sm:mt-5 md:mt-6 ${sectionType.textRelaxed}`}
              style={{ color: palette.body }}
            >
              Snap a candid, a selfie, or your favorite moment of the day and share it here. Your photos
              appear on the wall for everyone celebrating with {coupleDisplayName}.
            </p>
            <div className="mt-3 flex items-center justify-center sm:mt-4">
              <span className="h-px w-16 sm:w-24 md:w-32" style={dividerLineStyle} />
            </div>
          </div>

          <UploadForm onUploaded={() => fetchPhotos()} />
        </motion.article>

        {/* Wall */}
        <motion.article
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.65, ease: [0.22, 0.61, 0.36, 1], delay: 0.08 }}
          className="relative min-w-0 overflow-visible rounded-lg border px-3 py-5 sm:rounded-xl sm:px-5 sm:py-6 md:rounded-2xl md:px-6"
          style={cardContainerStyle}
        >
          <div className="mb-4 flex items-center justify-between gap-3 sm:mb-5">
            <div>
              <h3 className={`${cinzel.className} font-semibold ${sectionType.subheader}`} style={{ color: palette.heading }}>
                Shared Moments
              </h3>
              <p className={`font-goudy-italic ${sectionType.text}`} style={{ color: palette.body }}>
                {photos.length > 0 ? `${photos.length} photo${photos.length === 1 ? "" : "s"} from our guests` : "Captured by our loved ones"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => fetchPhotos(true)}
              aria-label="Refresh photos"
              className="rounded-full border p-2 transition hover:shadow-md"
              style={{ borderColor: fieldBorder, color: palette.heading }}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          </div>

          {loading ? (
            <div className="columns-2 gap-2 sm:columns-3 sm:gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="mb-2 animate-pulse rounded-lg bg-black/5 sm:mb-3" style={{ height: 120 + (i % 3) * 50 }} />
              ))}
            </div>
          ) : photos.length === 0 ? (
            <div className="py-10 text-center">
              <Camera className="mx-auto mb-3 h-8 w-8 opacity-50" style={{ color: palette.accent }} />
              <p className={`font-goudy-italic ${sectionType.text}`} style={{ color: palette.body }}>
                No photos yet — be the first to share a moment!
              </p>
            </div>
          ) : (
            <>
              <div className="columns-2 gap-2 sm:columns-3 sm:gap-3 lg:columns-4">
                <AnimatePresence initial={false}>
                  {shown.map((p, i) => (
                    <motion.button
                      key={p.id}
                      type="button"
                      layout
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setLightbox(i)}
                      className="group relative mb-2 block w-full break-inside-avoid overflow-hidden rounded-lg border bg-black/5 text-left sm:mb-3"
                      style={{ borderColor: fieldBorder }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`${p.url}=w600`}
                        alt={p.caption || `Photo by ${p.guest}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="block w-full transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent px-2 pb-1.5 pt-6 text-white">
                        <p className={`${cinzel.className} truncate text-[0.625rem] uppercase tracking-[0.14em] sm:text-[0.6875rem]`}>
                          {p.guest}
                        </p>
                        {p.caption && <p className="font-goudy-italic truncate text-xs opacity-90">{p.caption}</p>}
                      </div>
                    </motion.button>
                  ))}
                </AnimatePresence>
              </div>
              {visibleCount < photos.length && (
                <div className="mt-4 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + 12)}
                    className={`${cinzel.className} rounded-sm border px-5 py-2.5 font-semibold uppercase tracking-[0.18em] transition hover:shadow-md ${sectionType.label}`}
                    style={{ borderColor: fieldBorder, color: palette.heading }}
                  >
                    Show more
                  </button>
                </div>
              )}
            </>
          )}
        </motion.article>
      </div>

      <AnimatePresence>
        {lightbox !== null && (
          <Lightbox photos={shown} index={lightbox} onClose={() => setLightbox(null)} onIndex={setLightbox} />
        )}
      </AnimatePresence>
    </section>
  )
}
