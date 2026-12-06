"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useWatchProgress } from "@/lib/hooks/useWatchProgress";
import { episodeApi } from "@/lib/api";
import { SubtitleTrack } from "@/types/api";

interface VideoPlayerProps {
  episodeId: number;
  animeId: number;
  title: string;
  duration: number;
  onNext?: () => void;
  onPrev?: () => void;
}

interface AudioTrackOption {
  label: string;
  language: string;
  enabled: boolean;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

// Lista de faixas de áudio do elemento <video>.
// A API `audioTracks` existe no Chrome/Edge/Safari — no Firefox é
// undefined, e nesse caso a seção de áudio do menu fica escondida.
type VideoWithAudioTracks = HTMLVideoElement & {
  audioTracks?: AudioTrackList;
};

/**
 * VideoPlayer — player de vídeo com streaming via Route Handler server-side.
 *
 * - O <video src> aponta para /api/stream/[id] (Route Handler local)
 * - O Route Handler injeta o JWT server-side — token nunca exposto no browser
 * - Range requests funcionam nativamente (seek sem rebuffer)
 * - Suporte a arquivos grandes (2GB+) sem travar o browser
 * - Menu de configurações (⚙️): áudio, legendas e velocidade
 *
 * Áudio: usa `video.audioTracks` do navegador — as faixas embutidas no MKV
 * aparecem sem precisar de nada do backend (Chrome/Edge/Safari).
 *
 * Legendas: o navegador NÃO expõe as legendas embutidas no MKV, então elas
 * vêm do backend já extraídas para WebVTT
 * (GET /api/animes/{animeId}/episodes/{id}/subtitles). Como o arquivo .vtt
 * está em outra origem (o backend), o <video> usa crossOrigin="anonymous"
 * para o navegador permitir carregar as <track>.
 */
export default function VideoPlayer({
  episodeId,
  animeId,
  title,
  duration,
  onNext,
  onPrev,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hideControlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  // Lista de faixas de áudio do <video> atual (trocada no retry).
  // Guardada num ref para a seleção não depender do videoRef, cuja
  // mutação a regra react-hooks/immutability não permite em callbacks
  // que rodam depois de efeitos — e trocar a faixa ativa exige mutar
  // `track.enabled`, pois a API de AudioTrack não tem outra forma.
  const audioListRef = useRef<AudioTrackList | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Configurações
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audioSupported, setAudioSupported] = useState(false);
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [selectedAudioIndex, setSelectedAudioIndex] = useState<number | null>(null);
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [selectedSubtitle, setSelectedSubtitle] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);

  const { onTimeUpdate, onEnded } = useWatchProgress({ episodeId, duration });

  // *** SIMPLIFICADO: não há mais fetch/Blob — o src aponta direto para o Route Handler ***
  // O Route Handler em /api/stream/[episodeId] adiciona o Bearer token server-side
  const streamUrl = `/api/stream/${episodeId}`;

  // Base do backend para as URLs relativas de legenda (/subtitles/...)
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "";

  // Sincroniza volume (e reaplica após retry, que recria o <video>)
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
    }
  }, [volume]);

  // --- Legendas: busca as faixas extraídas pelo backend ---------------------
  useEffect(() => {
    let cancelled = false;
    episodeApi
      .getSubtitles(animeId, episodeId)
      .then((tracks) => {
        if (!cancelled) setSubtitles(tracks);
      })
      .catch(() => {
        if (!cancelled) setSubtitles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [animeId, episodeId]);

  // Aplica a legenda escolhida às <track> renderizadas.
  const applySubtitleSelection = useCallback((index: number | null) => {
    const video = videoRef.current;
    if (!video) return;
    const tracks = video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      tracks[i].mode = index !== null && i === index ? "showing" : "disabled";
    }
  }, []);

  // Reaplica a legenda quando as faixas chegam, quando o usuário troca
  // e quando o <video> é recriado pelo retry.
  useEffect(() => {
    applySubtitleSelection(selectedSubtitle);
  }, [subtitles, selectedSubtitle, applySubtitleSelection]);

  // --- Faixas de áudio -------------------------------------------------------
  const refreshAudioTracks = useCallback(() => {
    const video = videoRef.current as VideoWithAudioTracks | null;
    const list = video?.audioTracks;
    audioListRef.current = list ?? null;
    if (!video || !list) {
      setAudioSupported(false);
      setAudioTracks([]);
      return;
    }
    setAudioSupported(true);
    const options: AudioTrackOption[] = [];
    for (let i = 0; i < list.length; i++) {
      const track = list[i];
      options.push({
        label: track.label || `Áudio ${i + 1}`,
        language: track.language || "",
        enabled: track.enabled,
      });
    }
    setAudioTracks(options);
  }, []);

  // Reaplica a faixa de áudio escolhida (o retry recria o <video> e a
  // seleção volta para a primeira faixa — este efeito restaura a escolha).
  const applyAudioSelection = useCallback(
    (index: number | null) => {
      const list = audioListRef.current;
      if (!list || index === null) return;
      if (index >= list.length) return;
      for (let i = 0; i < list.length; i++) {
        list[i].enabled = i === index;
      }
      refreshAudioTracks();
    },
    [refreshAudioTracks]
  );

  const selectAudioTrack = useCallback(
    (index: number) => {
      setSelectedAudioIndex(index);
      applyAudioSelection(index);
    },
    [applyAudioSelection]
  );

  // Lê as faixas quando os metadados carregam e quando a lista muda.
  // O efeito depende de retryKey porque o retry recria o <video>.
  const [retryKey, setRetryKey] = useState(0);
  useEffect(() => {
    const video = videoRef.current as VideoWithAudioTracks | null;
    const list = video?.audioTracks;
    if (!video || !list) return;
    const onListChange = () => refreshAudioTracks();
    list.addEventListener("addtrack", onListChange);
    list.addEventListener("change", onListChange);
    return () => {
      list.removeEventListener("addtrack", onListChange);
      list.removeEventListener("change", onListChange);
    };
  }, [retryKey, refreshAudioTracks]);

  // Metadados carregados: (re)popula áudio e (re)aplica as escolhas.
  // É o ponto em que o navegador já conhece as faixas embutidas no MKV.
  const handleLoadedMetadata = useCallback(() => {
    refreshAudioTracks();
    applyAudioSelection(selectedAudioIndex);
    applySubtitleSelection(selectedSubtitle);
  }, [refreshAudioTracks, applyAudioSelection, applySubtitleSelection, selectedAudioIndex, selectedSubtitle]);

  const selectSubtitle = useCallback(
    (index: number | null) => {
      setSelectedSubtitle(index);
      applySubtitleSelection(index);
    },
    [applySubtitleSelection]
  );

  // Reaplica a velocidade (e reaplica após retry, que recria o <video>)
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, retryKey]);

  // Fecha o menu de configurações ao clicar fora dele
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        settingsRef.current &&
        !settingsRef.current.contains(e.target as Node)
      ) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [settingsOpen]);

  // Controles
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play();
    else video.pause();
  }, []);

  const handleSeek = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const time = Number(e.target.value);
    video.currentTime = time;
    setCurrentTime(time);
  }, []);

  const handleVolume = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const video = videoRef.current;
      if (!video) return;
      const vol = Number(e.target.value);
      video.volume = vol;
      setVolume(vol);
      setMuted(vol === 0);
    },
    []
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !muted;
    setMuted(!muted);
  }, [muted]);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  }, []);

  const skip = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = Math.max(
        0,
        Math.min(video.currentTime + seconds, duration)
      );
    },
    [duration]
  );

  // Auto-hide controls (não esconde enquanto o menu de configurações está aberto)
  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current);
    if (playing && !settingsOpen) {
      hideControlsTimer.current = setTimeout(
        () => setShowControls(false),
        3000
      );
    }
  }, [playing, settingsOpen]);

  // Atalhos de teclado
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement).tagName))
        return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          skip(10);
          break;
        case "ArrowLeft":
          skip(-10);
          break;
        case "f":
          toggleFullscreen();
          break;
        case "m":
          toggleMute();
          break;
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [togglePlay, skip, toggleFullscreen, toggleMute]);

  useEffect(() => {
    const onFsChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  // *** CORRIGIDO: retry re-monta o elemento <video> trocando a key ***
  // Antes chamava window.location.reload() que resetava o app inteiro.
  // Ao remontar, as <track> voltam com o render e as escolhas de áudio,
  // legenda e velocidade são reaplicadas (loadedmetadata + efeitos acima).
  const handleRetry = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setError(null);
    setLoading(true);
    setRetryKey((k) => k + 1);
  }, []);

  return (
    <div
      ref={containerRef}
      onMouseMove={resetHideTimer}
      onMouseLeave={() => playing && setShowControls(false)}
      onClick={togglePlay}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16/9",
        backgroundColor: "#000",
        borderRadius: fullscreen ? "0" : "12px",
        overflow: "hidden",
        cursor: showControls ? "default" : "none",
        userSelect: "none",
      }}
    >
      {/* Vídeo — src aponta para o Route Handler local, sem Blob.
          crossOrigin="anonymous" é necessário para as <track> de legenda,
          que vêm do backend (outra origem) como WebVTT. */}
      <video
        key={retryKey}
        ref={videoRef}
        src={streamUrl}
        crossOrigin="anonymous"
        style={{ width: "100%", height: "100%", display: "block" }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          onTimeUpdate(t);
          const buf = e.currentTarget.buffered;
          if (buf.length > 0) setBuffered(buf.end(buf.length - 1));
        }}
        onEnded={() => {
          setPlaying(false);
          onEnded();
        }}
        onWaiting={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onError={() => {
          setLoading(false);
          setError("Não foi possível carregar o vídeo. Tente novamente.");
        }}
        muted={muted}
      >
        {subtitles.map((track, i) => (
          <track
            key={`${track.language}-${i}`}
            kind="subtitles"
            src={`${apiBase}${track.url}`}
            srcLang={track.language}
            label={track.label}
          />
        ))}
      </video>

      {/* Loading spinner */}
      {loading && !error && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(0,0,0,0.6)",
          }}
        >
          <div
            style={{
              width: "48px",
              height: "48px",
              border: "3px solid rgba(255,255,255,0.2)",
              borderTopColor: "var(--accent)",
              borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
            }}
          />
        </div>
      )}

      {/* Erro */}
      {error && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(0,0,0,0.8)",
            gap: "1rem",
          }}
        >
          <span style={{ fontSize: "2rem" }}>⚠️</span>
          <p style={{ color: "#f87171", fontSize: "0.95rem" }}>{error}</p>
          <button
            onClick={handleRetry}
            style={{
              padding: "0.5rem 1.25rem",
              borderRadius: "8px",
              backgroundColor: "var(--accent)",
              color: "var(--background)",
              border: "none",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Ícone play/pause centralizado */}
      {!loading && !error && showControls && !playing && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              width: "64px",
              height: "64px",
              borderRadius: "50%",
              backgroundColor: "rgba(0,0,0,0.6)",
              backdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.5rem",
            }}
          >
            ▶
          </div>
        </div>
      )}

      {/* Controls overlay */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          background:
            "linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 100%)",
          padding: "2rem 1rem 0.75rem",
          transition: "opacity 0.3s ease",
          opacity: showControls ? 1 : 0,
          pointerEvents: showControls ? "auto" : "none",
        }}
      >
        {/* Título */}
        <p
          style={{
            fontSize: "0.85rem",
            color: "rgba(255,255,255,0.8)",
            marginBottom: "0.75rem",
            fontWeight: 500,
          }}
        >
          {title}
        </p>

        {/* Barra de progresso */}
        <div style={{ position: "relative", marginBottom: "0.5rem" }}>
          <div
            style={{
              position: "absolute",
              top: "50%",
              transform: "translateY(-50%)",
              left: 0,
              height: "3px",
              borderRadius: "3px",
              width: `${duration > 0 ? (buffered / duration) * 100 : 0}%`,
              backgroundColor: "rgba(255,255,255,0.2)",
              pointerEvents: "none",
            }}
          />
          <input
            type="range"
            min={0}
            max={duration || 100}
            value={currentTime}
            onChange={handleSeek}
            style={{
              width: "100%",
              height: "3px",
              appearance: "none",
              background: `linear-gradient(to right, var(--accent) ${progress}%, rgba(255,255,255,0.15) ${progress}%)`,
              borderRadius: "3px",
              cursor: "pointer",
              position: "relative",
            }}
          />
        </div>

        {/* Botões */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
            rowGap: "0.25rem",
          }}
        >
          {onPrev && (
            <button onClick={onPrev} style={btnStyle}>
              ⏮
            </button>
          )}
          <button
            onClick={togglePlay}
            style={{ ...btnStyle, fontSize: "1.1rem" }}
          >
            {playing ? "⏸" : "▶"}
          </button>
          {onNext && (
            <button onClick={onNext} style={btnStyle}>
              ⏭
            </button>
          )}
          <button onClick={() => skip(-10)} style={btnStyle} title="-10s">
            «10
          </button>
          <button onClick={() => skip(10)} style={btnStyle} title="+10s">
            10»
          </button>

          {/* Volume (escondido no mobile — o aparelho tem botão físico) */}
          <div
            className="player-volume"
            style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
          >
            <button onClick={toggleMute} style={btnStyle}>
              {muted || volume === 0 ? "🔇" : volume < 0.5 ? "🔉" : "🔊"}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={handleVolume}
              style={{
                width: "70px",
                height: "3px",
                appearance: "none",
                background: `linear-gradient(to right, white ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,0.2) ${(muted ? 0 : volume) * 100}%)`,
                borderRadius: "3px",
                cursor: "pointer",
              }}
            />
          </div>

          {/* Tempo */}
          <span
            style={{
              fontSize: "0.8rem",
              color: "rgba(255,255,255,0.7)",
              marginLeft: "auto",
              whiteSpace: "nowrap",
            }}
          >
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          {/* Configurações (áudio, legendas, velocidade) */}
          <div
            ref={settingsRef}
            style={{ position: "relative", display: "flex" }}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                setSettingsOpen((open) => !open);
              }}
              style={btnStyle}
              title="Configurações"
              aria-label="Configurações"
              aria-expanded={settingsOpen}
            >
              ⚙️
            </button>

            {settingsOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                role="menu"
                style={{
                  position: "absolute",
                  bottom: "calc(100% + 10px)",
                  right: 0,
                  width: "260px",
                  maxWidth: "calc(100vw - 2rem)",
                  maxHeight: "320px",
                  overflowY: "auto",
                  backgroundColor: "rgba(10,10,10,0.95)",
                  border: "1px solid rgba(255,255,255,0.15)",
                  borderRadius: "12px",
                  padding: "0.5rem",
                  zIndex: 20,
                  textAlign: "left",
                }}
              >
                {/* Áudio — só aparece quando o navegador expõe mais de 1 faixa */}
                {audioSupported && audioTracks.length > 1 && (
                  <div>
                    <p style={sectionTitleStyle}>Áudio</p>
                    {audioTracks.map((track, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          selectAudioTrack(i);
                          setSettingsOpen(false);
                        }}
                        style={optionStyle(track.enabled)}
                      >
                        {track.enabled ? "✓ " : ""}
                        {track.label}
                        {track.language ? ` (${track.language})` : ""}
                      </button>
                    ))}
                  </div>
                )}

                {/* Legendas */}
                <div>
                  <p style={sectionTitleStyle}>Legendas</p>
                  <button
                    onClick={() => {
                      selectSubtitle(null);
                      setSettingsOpen(false);
                    }}
                    style={optionStyle(selectedSubtitle === null)}
                  >
                    {selectedSubtitle === null ? "✓ " : ""}Desligado
                  </button>
                  {subtitles.length === 0 ? (
                    <p
                      style={{
                        fontSize: "0.8rem",
                        color: "rgba(255,255,255,0.45)",
                        padding: "0.5rem 0.75rem",
                      }}
                    >
                      Sem legendas disponíveis
                    </p>
                  ) : (
                    subtitles.map((track, i) => (
                      <button
                        key={`${track.language}-${i}`}
                        onClick={() => {
                          selectSubtitle(i);
                          setSettingsOpen(false);
                        }}
                        style={optionStyle(selectedSubtitle === i)}
                      >
                        {selectedSubtitle === i ? "✓ " : ""}
                        {track.label}
                      </button>
                    ))
                  )}
                </div>

                {/* Velocidade */}
                <div>
                  <p style={sectionTitleStyle}>Velocidade</p>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "0.25rem",
                    }}
                  >
                    {PLAYBACK_RATES.map((rate) => (
                      <button
                        key={rate}
                        onClick={() => {
                          setPlaybackRate(rate);
                          setSettingsOpen(false);
                        }}
                        style={{
                          minWidth: "52px",
                          minHeight: "40px",
                          padding: "0.25rem 0.5rem",
                          borderRadius: "8px",
                          border: "none",
                          background:
                            playbackRate === rate
                              ? "rgba(255,255,255,0.12)"
                              : "none",
                          color:
                            playbackRate === rate
                              ? "var(--accent)"
                              : "rgba(255,255,255,0.85)",
                          fontSize: "0.85rem",
                          fontWeight: playbackRate === rate ? 700 : 400,
                          cursor: "pointer",
                        }}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Fullscreen */}
          <button onClick={toggleFullscreen} style={btnStyle}>
            {fullscreen ? "⊡" : "⛶"}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        input[type="range"]::-webkit-slider-thumb {
          appearance: none;
          width: 12px; height: 12px;
          border-radius: 50%;
          background: white;
          cursor: pointer;
        }
        @media (max-width: 640px) {
          .player-volume { display: none; }
        }
      `}</style>
    </div>
  );
}

const btnStyle: React.CSSProperties = {
  background: "none",
  border: "none",
  cursor: "pointer",
  color: "rgba(255,255,255,0.85)",
  fontSize: "0.95rem",
  padding: "0.5rem",
  transition: "color 0.2s",
  display: "flex",
  alignItems: "center",
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: "0.7rem",
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "rgba(255,255,255,0.5)",
  padding: "0.75rem 0.75rem 0.25rem",
  margin: 0,
};

const optionStyle = (active: boolean): React.CSSProperties => ({
  display: "block",
  width: "100%",
  textAlign: "left",
  minHeight: "44px",
  padding: "0.5rem 0.75rem",
  background: active ? "rgba(255,255,255,0.1)" : "none",
  border: "none",
  borderRadius: "8px",
  color: active ? "var(--accent)" : "rgba(255,255,255,0.85)",
  fontSize: "0.85rem",
  fontWeight: active ? 600 : 400,
  cursor: "pointer",
});
