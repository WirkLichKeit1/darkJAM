import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Em ambientes sem sharp nativo (ex.: Termux/Android), o otimizador de
    // imagens do Next não funciona — o sharp WASM também não é suportado
    // pelo otimizador do Next 16. Ligue com NEXT_IMAGE_UNOPTIMIZED=1 no
    // .env.local (ou na linha de comando) para servir as imagens como estão.
    // Na Vercel (produção) a variável não é definida e a otimização segue ativa.
    unoptimized: process.env.NEXT_IMAGE_UNOPTIMIZED === "1",
    remotePatterns: [
      { protocol: "http", hostname: "localhost", port: "8080"},
      { protocol: "https", hostname: "*.onrender.com"},
      { protocol: "https", hostname: "res.cloudinary.com"},
    ],
  },

  /**
   * As imagens do armazenamento local são servidas pelo backend em /images/**.
   * O rewrite faz o caminho resolver no endereço do front, para o <Image>
   * (otimizado ou não) conseguir buscar o arquivo.
   */
  async rewrites() {
    return [
      {
        source: "/images/:path*",
        destination: `${process.env.API_URL || "http://localhost:8080"}/images/:path*`,
      },
    ];
  },

  /**
   * Atalho em português para a página de episódios do admin.
   */
  async redirects() {
    return [
      {
        source: "/admin/episodios",
        destination: "/admin/episodes",
        permanent: false,
      },
    ];
  },

  /**
   * *** ADICIONADO: variável server-side para o Route Handler de streaming ***
   *
   * API_URL       → usada server-side (Route Handlers, Server Components)
   *                 NÃO tem o prefixo NEXT_PUBLIC, então não vaza para o browser
   *
   * NEXT_PUBLIC_API_URL → continua existindo para o Axios client-side
   *                        (lib/api.ts, componentes "use client")
   *
   * No .env.local (desenvolvimento):
   *   API_URL=http://localhost:8080
   *   NEXT_PUBLIC_API_URL=http://localhost:8080
   *
   * No Vercel (produção):
   *   API_URL=https://seu-backend.onrender.com      (Environment Variable)
   *   NEXT_PUBLIC_API_URL=https://seu-backend.onrender.com
   */
  env: {
    API_URL: process.env.API_URL,
  },
};

export default nextConfig;