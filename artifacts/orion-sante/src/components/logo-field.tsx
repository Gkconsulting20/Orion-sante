import { useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Logo de la clinique (Cap, 11 déc. 2026) : configurable à la création de
 * la clinique et dans les paramètres, repris sur les rapports PDF et les
 * documents imprimés. Image PNG ou JPEG, redimensionnée dans le navigateur
 * (512 px max) puis stockée en data URL dans les paramètres (JSONB).
 */
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 512;

async function fileToLogoDataUrl(file: File): Promise<string> {
  if (file.type !== "image/png" && file.type !== "image/jpeg") {
    throw new Error("Le logo doit être une image PNG ou JPEG.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Image trop lourde : 2 Mo maximum.");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Image illisible."));
      img.src = url;
    });
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image illisible.");
    ctx.drawImage(img, 0, 0, w, h);
    // PNG pour garder la transparence éventuelle du logo.
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LogoField({
  value,
  onChange,
  disabled,
  testId = "logo",
}: {
  value: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  testId?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr("");
    try {
      onChange(await fileToLogoDataUrl(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Image illisible.");
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        {value ? (
          <img src={value} alt="Logo de la clinique" className="size-14 rounded-lg border bg-white object-contain" data-testid={`${testId}-preview`} />
        ) : (
          <span className="size-14 rounded-lg border border-dashed grid place-items-center text-muted-foreground" aria-hidden>
            <ImagePlus className="size-5" />
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()} data-testid={`button-${testId}-pick`}>
            <ImagePlus className="size-4 mr-1.5" /> {value ? "Changer le logo" : "Ajouter un logo"}
          </Button>
          {value && (
            <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange("")} data-testid={`button-${testId}-remove`}>
              <Trash2 className="size-4 mr-1.5" /> Retirer
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }}
          data-testid={`input-${testId}-file`}
        />
      </div>
      <p className="text-[11px] text-muted-foreground mt-2">
        PNG ou JPEG, 2 Mo maximum. Le logo apparaît sur les rapports PDF et les documents imprimés (factures, reçus, ordonnances).
      </p>
      {err && <p className="text-xs text-destructive mt-1" data-testid={`${testId}-error`}>{err}</p>}
    </div>
  );
}
