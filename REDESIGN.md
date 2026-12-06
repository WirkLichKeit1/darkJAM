# REDESIGN.md — Desenho simplificado custo zero (darkJAM)

> Documento de desenho, não de implementação. Descreve para onde o projeto
> deve caminhar quando a retomada sair do papel.
>
> **Status em dezembro de 2026:** o projeto foi pausado. O desenho original
> (abaixo) previa continuar no Cloudinary; na prática, a retomada de
> dezembro de 2026 **abandonou o Cloudinary por completo** — uploads e
> imagens passaram para o armazenamento local do backend, sem custo.
> As seções abaixo foram atualizadas para refletir o estado real; o que ainda
> não foi feito está marcado como futuro.

## Objetivo

Manter o darkJAM rodando com **custo $0** (só planos gratuitos), eliminando os
gargalos que fizeram o projeto ser abandonado em março de 2026: upload e
armazenamento de vídeos grandes passando por servidores que não foram feitos
para isso (Vercel e Render no plano gratuito).

## O problema hoje

O caminho do vídeo passa por dois saltos:

```
browser → Vercel (/api/stream) → backend (armazenamento local)
```

- **Streaming:** cada byte de vídeo atravessa o Route Handler do Next.js no
  Vercel e o backend antes de chegar ao player. Isso consome banda, tempo
  de execução e memória de dois serviços gratuitos ao mesmo tempo, e
  qualquer um deles pode derrubar a reprodução. (Antes passava ainda por um
  terceiro salto, o Cloudinary — eliminado na retomada.)
- **Upload:** hoje é `multipart/form-data` direto para o backend, que salva
  no armazenamento local e marca o episódio como `READY`. O arquivo passa
  pelo backend (ao contrário do desenho original, que previa upload direto
  ao storage), mas não há custo de serviço externo e não há limite de
  100 MB por arquivo — o limite de multipart do backend é de 2 GB.

## O desenho alvo

### 1. Playback direto via URL do storage — FUTURO, não implementado

```
backend gera URL do vídeo (assinada, curta duração)
        ↓
browser → <video src="https://..."> → storage
```

- O player aponta o `src` direto para a URL do arquivo no storage, **sem
  passar pelo Vercel nem pelo backend** durante a reprodução.
- O backend continua no controle de acesso: quando o usuário abre um
  episódio, o backend valida o JWT e devolve uma **URL assinada de curta
  duração** (expiração em minutos). Sem ela, o arquivo não é acessível
  diretamente.
- `Range` requests (seek) passam a ser resolvidos pelo próprio storage,
  que já suporta isso nativamente.

### 2. Upload direto browser → storage — IMPLEMENTADO (em forma adaptada)

- O upload não passa pelo Vercel e não depende de serviço externo pago:
  vai por multipart direto ao backend, que é o próprio host do
  armazenamento local. O princípio (um único fluxo, sem intermediário
  pago) é o mesmo do desenho original; só mudou o destino (disco local
  em vez do Cloudinary).
- O fluxo antigo do Cloudinary Upload Widget com preset unsigned foi
  removido por completo (frontend e backend).

## O que já foi feito (retomada de dezembro de 2026)

| Item | Status |
| --- | --- |
| Upload de vídeo por multipart direto ao backend (sem Cloudinary) | ✅ feito (PR #6) |
| Imagens no armazenamento local, servidas em `/images/**` com rewrite no front | ✅ feito (PR #5) |
| Player com menu de configurações (áudio, legendas, velocidade) | ✅ feito (PR #7) |
| Extração de legendas embutidas para WebVTT na hora do upload (ffmpeg) | ✅ feito no backend (PR #7) |
| Contagem de views só no início da reprodução | ✅ feito no backend (PR #7) |
| Correção do log de erro no streaming (despacho ASYNC) | ✅ feito no backend (PR #7) |
| Admin responsivo (sidebar vira menu horizontal, grades empilham) | ✅ feito (PR #6) |
| CI de lint + build (`.github/workflows/frontend.yml`) | ✅ feito |

## O que sai (quando o passo 1 for implementado)

| Sai | Por quê |
| --- | --- |
| Proxy de streaming no Next (`src/app/api/stream/[episodeId]/route.ts`) | O player passa a usar a URL assinada direto no storage; não há mais byte de vídeo atravessando o Vercel |
| Proxy de upload no Vercel (já removido na retomada) | O arquivo nunca passou por ele de fato |

## O que fica

- **Player customizado** (`src/components/player/VideoPlayer.tsx`) — só muda a origem do `src` (de `/api/stream/[id]` para a URL assinada devolvida pelo backend).
- **Painel admin** — CRUD de animes/episódios e upload por multipart, sem mudança de UX.
- **Histórico de exibição** (`useWatchProgress`) — continua salvando progresso no backend a cada 10 s, com save final no unload via `fetch` com `keepalive`.
- **Autenticação via JWT** — o backend continua validando token e role; o frontend só faz checagem de UX (ver `src/app/(admin)/admin/layout.tsx`).

## Custo estimado: $0 (dentro dos planos gratuitos)

| Serviço | Plano | Limite gratuito considerado |
| --- | --- | --- |
| Vercel | Hobby | Hospedagem do frontend; limites de banda/execução — **a confirmar na página do provedor** |
| Render | Free | Backend da API; sem vídeos passando por ele, o consumo cai drasticamente; limites de instância — **a confirmar na página do provedor** |
| Armazenamento | Disco local do backend | Sem custo de serviço externo; limitado ao disco da máquina que roda o backend |

A estimativa de $0 vale **enquanto o uso ficar dentro desses limites**. Como
o streaming passa a sair do storage (e não do Vercel/Render), o consumo dos
servidores cai para chamadas de API leves (auth, catálogo, progresso).

> **Limitação do desenho atual:** com o armazenamento local, o upload de
> vídeos grandes passa pelo backend — no plano gratuito do Render isso pode
> esbarrar em memória/timeout. No uso local (Termux), backend e storage
> estão na mesma máquina e isso não é um problema.

## Passos de migração (ordem sugerida)

1. **[ ] Backend:** endpoint que, dado um `episodeId` e um JWT válido, devolve a URL do vídeo (assinada, expiração curta). Sem isso, nada abaixo funciona.
2. **[ ] Frontend:** `VideoPlayer` passa a buscar a URL e usá-la como `src`, em vez de `/api/stream/[episodeId]`.
3. **[ ] Frontend:** remover `src/app/api/stream/[episodeId]/route.ts` e a variável `API_URL` server-side (que só existia para os Route Handlers e o rewrite de imagens — o rewrite também precisaria de outro destino).
4. **[obsoleto] Backend:** assinatura por upload para substituir o preset unsigned do Widget — o Widget não existe mais; o upload hoje é multipart ao backend.
5. **[parcial] Testes manuais:** streaming, seek e troca de episódio já testados localmente no Termux; falta testar a expiração da URL assinada (o player deve pedir uma nova URL ao backend quando expirar) e upload de arquivo grande.

## Riscos e pontos de atenção

- **URL assinada vazando:** a URL tem expiração curta justamente para que
  compartilhar o link não dê acesso permanente. O backend deve gerar uma
  nova a cada acesso ao episódio.
- **Expiração durante a reprodução:** se a URL expirar no meio de um
  episódio longo, o player precisa detectar o erro e pedir uma nova URL ao
  backend (sem recarregar a página).
- **Token não-httpOnly:** o JWT continua em cookie legível por JS (ver
  README.md, seção "Fluxo de autenticação"). Isso não muda com este
  redesenho; a mitigação continua sendo um login server-side com cookie
  httpOnly.
- **Legendas de episódios antigos:** a extração para WebVTT acontece na
  hora do upload; episódios upados antes disso só ganham legendas se forem
  upados novamente.

## Pendências conhecidas (não implementadas — ver corpo dos PRs da retomada)

- Endpoints legados de vídeo do backend (`video-signature` / `video-confirm`, do fluxo Cloudinary) não são mais usados pelo frontend e ficaram no backend como pendência.
- As senhas seed da migration V1 do backend não correspondem às documentadas; o reset foi feito direto no banco local. A correção definitiva seria uma migration V2 com os hashes certos.
- O `remotePattern` de `res.cloudinary.com` em `next.config.ts` foi mantido de propósito, por compatibilidade com dados antigos que ainda tenham URLs do Cloudinary.
