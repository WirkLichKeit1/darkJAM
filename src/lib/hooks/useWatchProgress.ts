import { useEffect, useRef, useCallback } from "react";
import { historyApi } from "@/lib/api";
import { isAuthenticated, getToken } from "@/lib/auth";

interface UseWatchProgressOptions {
  episodeId: number;
  duration: number; // duração total em segundos
  intervalSeconds?: number; // salva a cada X segundos (padrão: 10)
}

interface UseWatchProgressReturn {
  onTimeUpdate: (currentTime: number) => void;
  onEnded: () => void;
}

export function useWatchProgress({
  episodeId,
  duration,
  intervalSeconds = 10,
}: UseWatchProgressOptions): UseWatchProgressReturn {
  const lastSavedRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);

  const saveProgress = useCallback(
    async (progressSeconds: number, completed: boolean) => {
      if (!isAuthenticated()) return;
      try {
        await historyApi.saveProgress({ episodeId, progressSeconds, completed });
        lastSavedRef.current = progressSeconds;
      } catch {
        // falha silenciosa — não interrompe a experiência do usuário
      }
    },
    [episodeId]
  );

  // Salva ao sair da página
  useEffect(() => {
    const handleUnload = () => {
      if (currentTimeRef.current > 0) {
        const completed = duration > 0 && currentTimeRef.current / duration >= 0.95;
        // fetch com keepalive em vez de sendBeacon: o sendBeacon não permite
        // enviar o header Authorization, então o save final caía em 401.
        // keepalive: true mantém a requisição viva durante o unload.
        const token = getToken();
        if (!token) return;
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/history`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            episodeId,
            progressSeconds: Math.floor(currentTimeRef.current),
            completed,
          }),
          keepalive: true,
        }).catch(() => {
          // falha silenciosa — não interrompe a experiência do usuário
        });
      }
    };

    window.addEventListener("beforeunload", handleUnload);
    return () => window.removeEventListener("beforeunload", handleUnload);
  }, [episodeId, duration]);

  const onTimeUpdate = useCallback(
    (currentTime: number) => {
      currentTimeRef.current = currentTime;

      // Salva a cada N segundos
      if (currentTime - lastSavedRef.current >= intervalSeconds) {
        const completed = duration > 0 && currentTime / duration >= 0.95;
        saveProgress(Math.floor(currentTime), completed);
      }
    },
    [saveProgress, intervalSeconds, duration]
  );

  const onEnded = useCallback(() => {
    saveProgress(Math.floor(duration), true);
  }, [saveProgress, duration]);

  return { onTimeUpdate, onEnded };
}