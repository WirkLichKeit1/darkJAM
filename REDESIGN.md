# REDESIGN.md — Desenho simplificado custo zero (darkJAM)

> Documento de desenho, não de implementação. Descreve para onde o projeto
> deve caminhar quando a retomada sair do papel. Nada aqui foi implementado
> ainda — o código atual continua como está, exceto pelas limpezas descritas
> no README.md.

## Objetivo

Manter o darkJAM rodando com **custo $0** (só planos gratuitos), eliminando os
gargalos que fizeram o projeto ser abandonado em março de 2026: upload e
armazenamento de vídeos grandes passando por servidores que não foram feitos
para isso (Vercel e Render no plano gratuito).

## O problema hoje

O caminho do vídeo passa por três saltos:

```
browser → Vercel (/api/stream) → Render (backend) → Cloudinary (arquivo)
```

- **Streaming:** cada byte de vídeo atravessa o Route Handler do Next.js no
  Vercel e o backend no Render antes de chegar ao player. Isso consome
  banda, tempo de execução e memória de dois serviços gratuitos ao mesmo
  tempo, e qualquer um deles pode derrubar a reprodução.
- **Upload:** já é direto (browser → Cloudinary via Upload Widget), mas até
  esta retomada coexistiam três fluxos de upload no código, dois deles
  mortos ou quebrados. Agora existe um só (ver README.md, seção
  "Upload de vídeo").

## O desenho alvo

### 1. Playback direto via URL assinada do storage/CDN

```
backend gera URL assinada (curta duração)
        ↓
browser → <video src="https://res.cloudinary.com/..."> → Cloudinary CDN
```

- O player aponta o `src` direto para a URL do arquivo no CDN do
  Cloudinary (ou outro storage com CDN), **sem passar pelo Vercel nem pelo
  Render** durante a reprodução.
- O backend continua no controle de acesso: quando o usuário abre um
  episódio, o backend valida o JWT e devolve uma **URL assinada de curta
  duração** (expiração em minutos). Sem ela, o arquivo não é acessível
  diretamente.
- `Range` requests (seek) passam a ser resolvidos pelo próprio CDN, que já
  suporta isso nativamente.

### 2. Upload direto browser → storage, com assinatura do backend

- O upload continua direto do browser para o storage, sem o arquivo passar
  por Vercel ou Render — hoje via Cloudinary Upload Widget com preset
  **unsigned** (um único fluxo, o que já existe).
- Evolução prevista (quando o backend estiver pronto para isso): o backend
  assina cada upload (assinatura por episódio) e o frontend envia o arquivo
  direto ao Cloudinary com essa assinatura, em vez de depender de um preset
  unsigned. O fluxo continua sendo browser → storage; só muda quem autoriza.

## O que sai

| Sai | Por quê |
| --- | --- |
| Proxy de streaming no Next (`src/app/api/stream/[episodeId]/route.ts`) | O player passa a usar a URL assinada direto no CDN; não há mais byte de vídeo atravessando o Vercel |
| Proxy de upload no Vercel (já removido nesta retomada) | O arquivo nunca passou por ele de fato — o Widget já envia direto ao Cloudinary |

## O que fica

- **Player customizado** (`src/components/player/VideoPlayer.tsx`) — só muda a origem do `src` (de `/api/stream/[id]` para a URL assinada devolvida pelo backend).
- **Painel admin** — CRUD de animes/episódios e upload via Widget, sem mudança de UX.
- **Histórico de exibição** (`useWatchProgress`) — continua salvando progresso no backend a cada 10 s, com save final no unload via `fetch` com `keepalive`.
- **Autenticação via JWT** — o backend continua validando token e role; o frontend só faz checagem de UX (ver `src/app/(admin)/admin/layout.tsx`).

## Custo estimado: $0 (dentro dos planos gratuitos)

| Serviço | Plano | Limite gratuito considerado |
| --- | --- | --- |
| Vercel | Hobby | Hospedagem do frontend; limites de banda/execução — **a confirmar na página do provedor** |
| Render | Free | Backend da API; sem vídeos passando por ele, o consumo cai drasticamente; limites de instância — **a confirmar na página do provedor** |
| Cloudinary | Free | 25 GB de armazenamento; upload de até 100 MB por arquivo |

A estimativa de $0 vale **enquanto o uso ficar dentro desses limites**. Como
o streaming passa a sair do CDN (e não do Vercel/Render), o consumo dos
servidores cai para chamadas de API leves (auth, catálogo, progresso).

### Acima do limite gratuito do Cloudinary (100 MB por arquivo / 25 GB)

Sem pagar nada, as opções são:

1. **Comprimir o vídeo antes do envio** (ex.: re-encode para 720p com bitrate
   menor) até ficar abaixo de 100 MB.
2. **Dividir o episódio** em partes menores que 100 MB (o player precisaria
   tocar as partes em sequência — exige mudança no frontend e no modelo de
   dados).
3. **Aceitar só vídeos curtos** (trailers, episódios curtos) e recusar o
   restante no painel admin.
4. **Links externos** para vídeos hospedados fora do Cloudinary (ex.: o
   episódio aponta para uma URL externa em vez de um arquivo enviado).

Se nenhuma dessas opções for aceitável, o próximo passo seria um plano pago
do Cloudinary (ou migração para outro storage) — preço **a confirmar na
página do provedor** no momento da decisão.

## Passos de migração (ordem sugerida)

1. **Backend:** endpoint que, dado um `episodeId` e um JWT válido, devolve a
   URL assinada do vídeo (expiração curta). Sem isso, nada abaixo funciona.
2. **Frontend:** `VideoPlayer` passa a buscar a URL assinada e usá-la como
   `src`, em vez de `/api/stream/[episodeId]`.
3. **Frontend:** remover `src/app/api/stream/[episodeId]/route.ts` e a
   variável `API_URL` server-side (que só existia para os Route Handlers).
4. **Backend (opcional):** assinatura por upload para substituir o preset
   unsigned do Widget.
5. **Testes manuais:** seek, troca de episódio, expiração da URL assinada
   (o player deve pedir uma nova URL ao backend quando expirar), e upload
   de arquivo próximo de 100 MB.

## Riscos e pontos de atenção

- **URL assinada vazando:** a URL tem expiração curta justamente para que
  compartilhar o link não dê acesso permanente. O backend deve gerar uma
  nova a cada acesso ao episódio.
- **Expiração durante a reprodução:** se a URL expirar no meio de um
  episódio longo, o player precisa detectar o erro e pedir uma nova URL ao
  backend (sem recarregar a página).
- **Preset unsigned do Widget:** hoje qualquer pessoa com o cloud name e o
  preset consegue enviar arquivos para a conta. Mitigação: restringir o
  preset (formatos, tamanho, pasta) e, no futuro, trocar por upload
  assinado pelo backend.
- **Token não-httpOnly:** o JWT continua em cookie legível por JS (ver
  README.md, seção "Fluxo de autenticação"). Isso não muda com este
  redesenho; a mitigação continua sendo um login server-side com cookie
  httpOnly.
