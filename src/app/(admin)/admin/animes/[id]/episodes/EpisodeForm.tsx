"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { episodeApi } from "@/lib/api";
import { EpisodeResponse, EpisodeRequest } from "@/types/api";
import { Button, Input } from "@/components/ui";

interface EpisodeFormProps {
  animeId: number;
  initial?: EpisodeResponse;
}

export default function EpisodeForm({ animeId, initial }: EpisodeFormProps) {
  const router = useRouter();
  const isEditing = !!initial;

  const [form, setForm] = useState<EpisodeRequest>({
    title: initial?.title ?? "",
    episodeNumber: initial?.episodeNumber ?? 1,
    seasonNumber: initial?.seasonNumber ?? 1,
    synopsis: initial?.synopsis ?? "",
    durationSeconds: initial?.durationSeconds ?? undefined,
    published: initial?.published ?? false,
  });

  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<
    "idle" | "uploading" | "done" | "error"
  >("idle");
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof EpisodeRequest, value: unknown) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      let episode: EpisodeResponse;
      if (isEditing) {
        episode = await episodeApi.update(animeId, initial!.id, form);
      } else {
        episode = await episodeApi.create(animeId, form);
      }

      if (thumbnailFile) {
        await episodeApi.uploadThumbnail(animeId, episode.id, thumbnailFile);
      }

      if (videoFile) {
        // Upload do vídeo direto para o backend (multipart), que salva no
        // armazenamento local e já marca o episódio como READY. Sem
        // Cloudinary e sem variáveis de ambiente.
        setUploadPhase("uploading");
        try {
          await episodeApi.uploadVideo(animeId, episode.id, videoFile);
        } catch {
          setLoading(false);
          setUploadPhase("error");
          setError(
            "Episódio salvo, mas o upload do vídeo falhou. Abra a edição do episódio e tente enviar o vídeo novamente."
          );
          return;
        }
        setUploadPhase("done");
        setLoading(false);
        setTimeout(() => router.push(`/admin/animes/${animeId}/edit`), 1200);
        return;
      }

      setLoading(false);
      router.push(`/admin/animes/${animeId}/edit`);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        (err as Error)?.message ??
        "Erro ao salvar episódio.";
      setError(msg);
      setLoading(false);
      setUploadPhase("error");
    }
  };

  const isSubmitting = loading || uploadPhase === "uploading" || uploadPhase === "done";

  const selectStyle: React.CSSProperties = {
    backgroundColor: "var(--surface-alt)",
    border: "1px solid var(--border)",
    borderRadius: "8px",
    padding: "0.65rem 1rem",
    fontSize: "0.9rem",
    color: "var(--text-primary)",
    outline: "none",
    width: "100%",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: "0.8rem",
    fontWeight: 500,
    color: "var(--text-secondary)",
    letterSpacing: "0.03em",
    display: "block",
    marginBottom: "0.4rem",
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{ display: "flex", flexDirection: "column", gap: "1.25rem", maxWidth: "700px" }}
    >
      <Input label="Título *" value={form.title} onChange={(e) => set("title", e.target.value)} required />

      <div className="episode-form-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
        <Input
          label="Temporada"
          type="number" min={1}
          value={form.seasonNumber ?? 1}
          onChange={(e) => set("seasonNumber", Number(e.target.value))}
        />
        <Input
          label="Número do episódio *"
          type="number" min={1}
          value={form.episodeNumber}
          onChange={(e) => set("episodeNumber", Number(e.target.value))}
          required
        />
        <Input
          label="Duração (segundos)"
          type="number" min={1}
          value={form.durationSeconds ?? ""}
          onChange={(e) => set("durationSeconds", e.target.value ? Number(e.target.value) : undefined)}
        />
      </div>

      <div>
        <label style={labelStyle}>Sinopse</label>
        <textarea
          value={form.synopsis ?? ""}
          onChange={(e) => set("synopsis", e.target.value)}
          rows={3}
          style={{ ...selectStyle, resize: "vertical", fontFamily: "inherit" }}
        />
      </div>

      <label style={{ display: "flex", alignItems: "center", gap: "0.75rem", cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={form.published}
          onChange={(e) => set("published", e.target.checked)}
          style={{ width: "16px", height: "16px", accentColor: "var(--accent)" }}
        />
        <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>
          Publicado (visível para usuários)
        </span>
      </label>

      {/* Upload do vídeo direto para o backend */}
      <div>
        <label style={labelStyle}>
          Vídeo
          <span style={{ color: "var(--text-muted)", fontWeight: 400 }}> (mp4, mkv, avi, webm)</span>
        </label>

        {uploadPhase === "idle" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {initial?.videoStatus === "READY" && (
              <p style={{ fontSize: "0.75rem", color: "#4ade80" }}>
                ✓ Vídeo já enviado e pronto — escolha um arquivo abaixo para substituir
              </p>
            )}
            {initial?.videoStatus === "PROCESSING" && (
              <p style={{ fontSize: "0.75rem", color: "#fb923c" }}>
                ⏳ Vídeo em processamento
              </p>
            )}
            <input
              type="file"
              accept="video/*"
              onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
              style={{ ...selectStyle, cursor: "pointer" }}
              disabled={isSubmitting}
            />
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              O vídeo é enviado direto para o servidor ao salvar. Arquivos grandes podem demorar — aguarde o upload terminar.
            </p>
          </div>
        )}

        {uploadPhase === "uploading" && (
          <div style={{
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            backgroundColor: "var(--surface-alt)",
            border: "1px solid var(--border)",
            fontSize: "0.85rem",
            color: "var(--text-secondary)",
          }}>
            ⏳ Enviando vídeo para o servidor...
          </div>
        )}

        {uploadPhase === "done" && (
          <div style={{
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            backgroundColor: "#16a34a15",
            border: "1px solid #4ade8030",
            fontSize: "0.85rem",
            color: "#4ade80",
          }}>
            ✓ Vídeo enviado com sucesso! Redirecionando...
          </div>
        )}
      </div>

      {/* Upload thumbnail */}
      <div>
        <label style={labelStyle}>Thumbnail</label>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => setThumbnailFile(e.target.files?.[0] ?? null)}
          style={{ ...selectStyle, cursor: "pointer" }}
          disabled={isSubmitting}
        />
        {initial?.thumbnailUrl && !thumbnailFile && (
          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.35rem" }}>
            ✓ Thumbnail atual mantida
          </p>
        )}
      </div>

      {error && (
        <p style={{
          fontSize: "0.85rem",
          color: "#f87171",
          backgroundColor: "#ef444415",
          border: "1px solid #ef444430",
          borderRadius: "8px",
          padding: "0.75rem 1rem",
          lineHeight: 1.6,
        }}>
          {error}
        </p>
      )}

      <div style={{ display: "flex", gap: "0.75rem", paddingTop: "0.5rem" }}>
        <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
          {uploadPhase === "uploading" ? "Enviando vídeo..."
            : uploadPhase === "done" ? "Concluído!"
            : loading ? "Salvando..."
            : isEditing ? "Salvar alterações"
            : "Criar episódio"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => router.push(`/admin/animes/${animeId}/edit`)}
          disabled={isSubmitting}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
