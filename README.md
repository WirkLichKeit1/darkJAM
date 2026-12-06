[🇺🇸 Read in English](README.en.md)

# darkJAM

Frontend de uma plataforma de streaming de animes. Construído com Next.js 16 usando o App Router, com player de vídeo customizado, painel administrativo e rastreamento completo de histórico de exibição.

> **Status:** projeto em pausa desde dezembro de 2026. O código está funcional
> (testado localmente no Termux com o backend em `localhost:8080`); este README
> descreve o estado atual do código.

## Stack

- **Next.js 16** (App Router)
- **React 19** + **TypeScript**
- **Tailwind CSS 4** + variáveis CSS para tematização
- **Axios** para requisições à API com injeção automática do JWT
- **js-cookie** para armazenamento do token
- **`src/proxy.ts`** para proteção de rotas na camada de edge

## Requisitos

- Node.js 18+
- npm, yarn ou pnpm
- Uma instância em execução do [anime-api](https://github.com/WirkLichKeit1/java-animes-manager) (o backend)

## Variáveis de ambiente

Crie um arquivo `.env.local` na raiz do projeto (veja `.env.example` para a lista completa de variáveis):

```env
# Usada somente server-side — por Route Handlers, Server Components e rewrites
# Nunca é incluída no bundle do cliente
API_URL=http://localhost:8080

# Usada client-side pelo Axios (lib/api.ts) e para montar as URLs das legendas
NEXT_PUBLIC_API_URL=http://localhost:8080

# Desativa a otimização de imagens do Next — só em ambientes sem sharp nativo
# (ex.: Termux/Android). Na Vercel deixe comentado para manter a otimização.
# NEXT_IMAGE_UNOPTIMIZED=1
```

Em desenvolvimento, `API_URL` e `NEXT_PUBLIC_API_URL` apontam para o mesmo endereço. Em produção no Vercel, adicione as duas como variáveis de ambiente nas configurações do projeto. `API_URL` nunca é exposta ao browser.

Não há mais nenhuma variável do Cloudinary: o projeto não usa Cloudinary desde
a retomada de dezembro de 2026 (uploads e imagens usam o armazenamento local
do backend).

## Executando localmente

```bash
npm install
npm run dev
```

A aplicação estará disponível em `http://localhost:3000`.

### No Termux (Android/ARM64)

O Turbopack não tem suporte a Android/ARM64 — use o Webpack, e desative a
otimização de imagens (o `sharp` não tem binário nativo para ARM64 e o
otimizador `/_next/image` retorna 500):

```bash
NEXT_IMAGE_UNOPTIMIZED=1 npx next dev --webpack
```

Para o build de produção no Termux: `npx next build --webpack`.

## Build de produção

```bash
npm run build
npm run start
```

## Estrutura do projeto

```
src/
├── app/
│   ├── (admin)/admin/        # Painel admin
│   │   ├── layout.tsx        # Guard — valida o JWT server-side (exp + role)
│   │   ├── AdminShell.tsx    # Sidebar e layout (client component)
│   │   ├── page.tsx          # Dashboard com estatísticas
│   │   ├── animes/           # CRUD de animes
│   │   │   ├── page.tsx
│   │   │   ├── new/page.tsx
│   │   │   └── [id]/
│   │   │       ├── edit/page.tsx
│   │   │       └── episodes/
│   │   │           ├── EpisodeForm.tsx  # Formulário com upload por FormData
│   │   │           ├── new/page.tsx
│   │   │           └── [epId]/edit/page.tsx
│   │   └── episodes/page.tsx # Lista global de episódios
│   ├── (auth)/               # Páginas de login e cadastro
│   ├── (main)/               # Páginas públicas
│   │   ├── animes/           # Listagem, detalhe e exibição
│   │   ├── favorites/        # Favoritos do usuário
│   │   └── history/          # Histórico de exibição
│   └── api/
│       └── stream/[episodeId]/
│           └── route.ts      # Proxy server-side para streaming de vídeo
├── components/
│   ├── anime/                # AnimeCard, AnimeFilters
│   ├── layout/               # Navbar, Footer
│   ├── player/               # VideoPlayer (controles + menu de configurações)
│   └── ui/                   # Button, Input, Badge, Skeleton
├── lib/
│   ├── api.ts                # Instância Axios e funções tipadas da API
│   ├── auth.ts               # Armazenamento do token via cookie
│   ├── images.ts             # Normalização de URLs de imagem da API
│   └── hooks/
│       ├── useAuth.ts        # Login, cadastro, logout
│       └── useWatchProgress.ts # Salvamento periódico + fetch com keepalive no unload
├── proxy.ts                  # Middleware de edge para proteção de rotas
└── types/
    └── api.ts                # Tipos TypeScript para todos os contratos da API
```

## Fluxo de autenticação

Após o login, o JWT é armazenado em um cookie via `js-cookie`.

> **Atenção — o token NÃO é httpOnly.** O cookie é legível por JavaScript, então um XSS bem-sucedido poderia roubar o token. A mitigação futura seria um Route Handler de login server-side que grave o token em cookie `httpOnly` (com `SameSite` e `Secure`). Até lá, a defesa depende de não haver XSS na aplicação (nunca renderizar HTML não sanitizado, manter dependências atualizadas).

O middleware `proxy.ts` roda na camada de edge e redireciona requisições não autenticadas para `/login` com base na presença do cookie.

A proteção de rotas do painel admin opera em dois níveis:

1. **`proxy.ts`** — verificação rápida do cookie no edge; redireciona se não houver token
2. **`src/app/(admin)/admin/layout.tsx`** — Server Component que decodifica o payload do JWT server-side, verifica a expiração (`exp`) e a role, e chama `redirect()` antes de renderizar qualquer coisa se a checagem falhar. Ele **não** confia no cookie `user` (JSON setado no cliente, facilmente forjável). A role é normalizada para aceitar tanto `ADMIN` quanto `ROLE_ADMIN` (o backend grava a autoridade do Spring no claim `role`).

Isso garante que mesmo que alguém construa manualmente um cookie `user` com role `ADMIN`, o layout irá interceptar no servidor antes de qualquer interface administrativa ser enviada ao cliente.

> **A checagem do layout é apenas UX.** A segurança real continua no backend: todo endpoint admin deve validar o JWT (assinatura + role) server-side, pois nada do que roda/valida no frontend é confiável.

## Imagens (armazenamento local)

As imagens (capas, banners, thumbnails) ficam no armazenamento local do
backend, que as serve em `/images/**`. O backend devolve caminhos relativos
(ex.: `images/abc.jpg`) nos campos `coverImageUrl`, `bannerImageUrl` e
`thumbnailUrl`; o helper `resolveImageUrl` (`src/lib/images.ts`) normaliza
esses caminhos para o `<Image>` do Next.js.

O `next.config.ts` tem um rewrite `/images/:path*` → backend (`API_URL`),
para que as imagens resolvam no endereço do front. Os `remotePatterns`
incluem `localhost:8080` e `*.onrender.com`, e mantêm `res.cloudinary.com`
apenas por compatibilidade com dados antigos que ainda tenham URLs do
Cloudinary (o projeto usou Cloudinary até março de 2026).

Em ambientes sem `sharp` nativo (Termux/Android), a otimização de imagens do
Next não funciona — ligue `NEXT_IMAGE_UNOPTIMIZED=1` para servir as imagens
como estão (ver "No Termux" acima). Na Vercel a otimização segue ativa.

## Upload de vídeo

O upload de vídeo é feito por `multipart/form-data` direto para o backend —
sem Cloudinary e sem widget de terceiros:

1. Admin preenche o formulário do episódio e escolhe o arquivo de vídeo
2. O episódio é salvo no banco de dados
3. O frontend envia o arquivo com `episodeApi.uploadVideo` (`POST /api/animes/{animeId}/episodes/{id}/video`, campo `file`)
4. O backend salva o arquivo no armazenamento local e marca o episódio como `READY`
5. Na hora do upload, o backend extrai as legendas embutidas do arquivo (ffmpeg → WebVTT), quando houver

O upload da thumbnail segue o mesmo padrão (`POST .../episodes/{id}/thumbnail`).
O limite de multipart no backend é de 2 GB. Episódios criados começam como
rascunho (`published: false`); a edição do anime no admin lista também os
rascunhos (endpoint paginado).

## Streaming de vídeo

Os vídeos não são buscados diretamente do backend pelo browser. O player aponta seu `src` para `/api/stream/[episodeId]`, que é um Route Handler do Next.js responsável por:

1. Ler o JWT do cookie server-side
2. Encaminhar a requisição ao backend com o header `Authorization`
3. Repassar os headers `Range` para suporte a seek
4. Transmitir o corpo da resposta diretamente sem carregá-lo em memória

O motivo do proxy é técnico: o elemento `<video>` do browser não consegue enviar o header `Authorization`, então o Route Handler injeta o token server-side e evita expor o token na URL do vídeo. **Isso não significa que o JWT esteja fora do JavaScript do cliente** — o token é gravado com `js-cookie` e, portanto, é legível por JS (veja a seção de autenticação). A remoção desse proxy em favor de playback direto via URL do storage está descrita em [`REDESIGN.md`](REDESIGN.md).

O backend transmite o arquivo do armazenamento local com suporte a `Range`
e conta a visualização só no início da reprodução.

## Player de vídeo

O `VideoPlayer` (`src/components/player/VideoPlayer.tsx`) é customizado:

- Controles: play/pause, barra de progresso (com faixa de buffer), volume, pular ±10 s, tela cheia, auto-hide dos controles, atalhos de teclado (espaço, setas, `f`, `m`), spinner de carregamento e retry sem recarregar a página
- **Menu de configurações (⚙️)** com três seções:
  - **Áudio** — troca a faixa de áudio embutida no arquivo (ex.: MKV com várias faixas), via a API `video.audioTracks` do navegador (Chrome/Edge/Safari; no Firefox a API não existe e a seção fica escondida)
  - **Legendas** — lista as legendas extraídas pelo backend na hora do upload (WebVTT, via `GET /api/animes/{animeId}/episodes/{id}/subtitles`), com opção "Desligado". Episódios upados antes dessa extração só ganham legendas se forem upados novamente
  - **Velocidade** — 0.5x, 0.75x, 1x, 1.25x, 1.5x, 2x
- No mobile, o menu tem rolagem interna e área de toque de 44 px; o slider de volume é escondido (o aparelho tem botão físico de volume)

## Progresso de exibição

O hook `useWatchProgress` salva o progresso de reprodução no backend a cada 10 segundos. Quando o usuário navega para outra página ou fecha a aba, um salvamento final é enviado via `fetch` com `keepalive: true` e header `Authorization: Bearer <token>`, para garantir que a requisição seja concluída mesmo durante o descarregamento da página. (A versão anterior usava `navigator.sendBeacon`, que não permite enviar o header `Authorization` — o save final caía em 401.)

O progresso só é salvo para usuários autenticados. A reprodução sem autenticação funciona normalmente, mas o progresso não é persistido.

## Painel administrativo

Acessível em `/admin`. Apenas usuários com o perfil `ADMIN` podem acessá-lo.

Funcionalidades:
- Dashboard com contagem de animes por status
- CRUD de animes com upload de capa e banner
- CRUD de episódios com upload de vídeo (multipart) e thumbnail
- Lista global de episódios em `/admin/episodes` (`/admin/episodios` redireciona para lá)
- Rastreamento de status do vídeo (Processando / Pronto / Erro)
- Estados de rascunho e publicado para episódios
- Layout responsivo: no celular a sidebar vira menu horizontal e as grades empilham

## Deploy (Vercel)

1. Conecte o repositório a um projeto Vercel
2. Adicione as variáveis de ambiente em **Settings → Environment Variables**:
   - `API_URL` — URL do backend (ex: `https://seu-backend.onrender.com`)
   - `NEXT_PUBLIC_API_URL` — mesma URL, exposta ao browser para o Axios
3. Faça o deploy

O arquivo `proxy.ts` é reconhecido automaticamente pelo Next.js 16 como ponto de entrada do middleware de edge.

## CI

O workflow `.github/workflows/frontend.yml` roda em push e PR para a `main`:
`npm ci`, `npm run lint` e `npm run build` (Node 20, ubuntu).

## Lint

```bash
npm run lint
```

O ESLint está configurado com `eslint-config-next/core-web-vitals` e `eslint-config-next/typescript`.
