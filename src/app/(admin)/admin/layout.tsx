// *** SEM "use client" — este é um Server Component ***
// Isso permite ler cookies server-side e redirecionar antes de renderizar qualquer coisa.
// A sidebar interativa ficou no AdminShell.tsx (client component separado).

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AdminShell from "./AdminShell";

/**
 * Layout do painel admin.
 *
 * Por ser Server Component, pode verificar o cookie de autenticação
 * diretamente no servidor — sem expor lógica de auth para o cliente
 * e sem depender apenas do proxy.ts (que faz verificação superficial).
 *
 * A role é lida do payload do próprio JWT (campo `role`) e NÃO do cookie
 * `user` — aquele cookie é um JSON setado no cliente via js-cookie e
 * qualquer pessoa pode forjá-lo ou editá-lo no DevTools. Confiar nele
 * para autorização era equivalente a não checar nada.
 *
 * O token é apenas decodificado server-side (base64url, sem validação de
 * assinatura — isso é papel do backend). Também é verificada a expiração
 * (`exp`) do payload.
 *
 * ATENÇÃO: esta checagem no frontend é apenas UX — ela evita o flash de
 * conteúdo protegido e redireciona cedo. A segurança real continua no
 * backend: todo endpoint admin deve validar o JWT (assinatura + role)
 * server-side, pois nada do que roda/valida no frontend é confiável.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get("token")?.value;

  // Sem token → manda para login
  if (!token) {
    redirect("/login");
  }

  const payload = decodeJwtPayload(token);

  // Token malformado (não é um JWT com 3 partes decodificáveis) → login
  if (!payload) {
    redirect("/login");
  }

  // Token expirado → login
  if (isTokenExpired(payload)) {
    redirect("/login");
  }

  // Role diferente de ADMIN → manda para home sem mostrar nada do admin
  // O backend grava o claim `role` do JWT como autoridade do Spring
  // ("ROLE_ADMIN"), não como nome da role ("ADMIN") — por isso a
  // comparação usa a role normalizada (sem o prefixo "ROLE_").
  if (normalizeRole(payload.role) !== "ADMIN") {
    redirect("/");
  }

  // Usuário é ADMIN — renderiza o shell com a sidebar
  return <AdminShell>{children}</AdminShell>;
}

interface JwtPayload {
  role?: unknown;
  exp?: unknown;
}

/**
 * Normaliza a role lida do claim `role` do JWT.
 * O backend grava a autoridade do Spring ("ROLE_ADMIN"), enquanto o
 * resto do frontend usa o nome da role ("ADMIN"). Remove o prefixo
 * "ROLE_" quando presente, para que ambos os formatos sejam aceitos.
 * Retorna null se o valor não for uma string.
 */
function normalizeRole(role: unknown): string | null {
  if (typeof role !== "string") return null;
  return role.startsWith("ROLE_") ? role.slice("ROLE_".length) : role;
}

/**
 * Verifica se o token expirou, comparando o `exp` do payload (em segundos)
 * com o instante atual.
 * Fica em nível de módulo para não chamar Date.now() durante o render
 * (a regra react-hooks/purity sinaliza funções impuras no corpo do
 * componente, mesmo em Server Components).
 */
function isTokenExpired(payload: JwtPayload): boolean {
  return typeof payload.exp === "number" && payload.exp * 1000 < Date.now();
}

/**
 * Decodifica o payload de um JWT (base64url) sem validar a assinatura.
 * Retorna null se o token não tiver o formato esperado ou não decodificar.
 * A validação criptográfica do token é responsabilidade do backend.
 */
function decodeJwtPayload(token: string): JwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64, "base64").toString("utf-8");
    return JSON.parse(json) as JwtPayload;
  } catch {
    return null;
  }
}
