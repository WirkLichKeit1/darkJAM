"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { episodeApi } from "@/lib/api";
import { EpisodeResponse, PageResponse } from "@/types/api";
import { Button, Badge, Skeleton } from "@/components/ui";

export default function AdminEpisodesPage() {
  const [data, setData] = useState<PageResponse<EpisodeResponse> | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [deleting, setDeleting] = useState<number | null>(null);

  // Em useCallback para poder ser dependência do useEffect sem violar
  // a regra react-hooks/exhaustive-deps.
  const fetchEpisodes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await episodeApi.getAllAdminEpisodes(page, 20);
      setData(res);
    } catch {}
    finally { setLoading(false); }
  }, [page]);

  useEffect(() => { fetchEpisodes(); }, [fetchEpisodes]);

  const handleDelete = async (ep: EpisodeResponse) => {
    if (!confirm(`Deletar episódio "${ep.title}"? Esta ação não pode ser desfeita.`)) return;
    setDeleting(ep.id);
    try {
      await episodeApi.delete(ep.animeId, ep.id);
      await fetchEpisodes();
    } catch {
      alert("Erro ao deletar episódio.");
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
        <h1 style={{ fontSize: "1.75rem", fontWeight: 800, letterSpacing: "-0.03em" }}>Episódios</h1>
      </div>

      {/* Lista */}
      <div style={{ backgroundColor: "var(--surface)", border: "1px solid var(--border)", borderRadius: "12px", overflow: "hidden" }}>
        {loading ? (
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} style={{ padding: "1rem", borderBottom: "1px solid var(--border)" }}>
              <Skeleton width="60%" height="1rem" />
            </div>
          ))
        ) : data?.content.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
            Nenhum episódio cadastrado
          </div>
        ) : (
          data?.content.map((ep) => (
            <div
              key={ep.id}
              style={{
                display: "flex", alignItems: "center", flexWrap: "wrap", gap: "1rem",
                padding: "0.875rem 1rem", borderBottom: "1px solid var(--border)",
                transition: "background-color 0.15s",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--surface-alt)")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                  {ep.animeTitle} · T{ep.seasonNumber} · EP{ep.episodeNumber}
                </p>
                <p style={{ fontWeight: 600, fontSize: "0.9rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {ep.title}
                </p>
              </div>

              <Badge variant={ep.videoStatus === "READY" ? "success" : ep.videoStatus === "PROCESSING" ? "warning" : "error"}>
                {ep.videoStatus === "READY" ? "Pronto" : ep.videoStatus === "PROCESSING" ? "Processando" : "Erro"}
              </Badge>

              <Badge variant={ep.published ? "success" : "default"}>
                {ep.published ? "Publicado" : "Rascunho"}
              </Badge>

              <div style={{ display: "flex", gap: "0.5rem", flexShrink: 0 }}>
                <Link href={`/admin/animes/${ep.animeId}/episodes/${ep.id}/edit`}>
                  <Button variant="secondary" size="sm">Editar</Button>
                </Link>
                <Button
                  variant="danger"
                  size="sm"
                  loading={deleting === ep.id}
                  onClick={() => handleDelete(ep)}
                >
                  Deletar
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Paginação */}
      {data && data.totalPages > 1 && (
        <div style={{ display: "flex", justifyContent: "center", gap: "0.5rem", marginTop: "1.5rem" }}>
          <button onClick={() => setPage((p) => p - 1)} disabled={page === 0}
            style={{ padding: "0.4rem 0.75rem", borderRadius: "6px", fontSize: "0.85rem", backgroundColor: "var(--surface-alt)", color: page === 0 ? "var(--text-muted)" : "var(--text-primary)", border: "1px solid var(--border)", cursor: page === 0 ? "not-allowed" : "pointer", opacity: page === 0 ? 0.5 : 1 }}>
            ← Anterior
          </button>
          <span style={{ padding: "0.4rem 0.75rem", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
            {page + 1} / {data.totalPages}
          </span>
          <button onClick={() => setPage((p) => p + 1)} disabled={data.last}
            style={{ padding: "0.4rem 0.75rem", borderRadius: "6px", fontSize: "0.85rem", backgroundColor: "var(--surface-alt)", color: data.last ? "var(--text-muted)" : "var(--text-primary)", border: "1px solid var(--border)", cursor: data.last ? "not-allowed" : "pointer", opacity: data.last ? 0.5 : 1 }}>
            Próxima →
          </button>
        </div>
      )}
    </div>
  );
}
