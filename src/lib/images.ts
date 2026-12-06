/**
 * Normaliza URLs de imagem vindas da API para uso no `next/image`.
 *
 * O backend devolve caminhos de armazenamento local sem barra inicial
 * (ex.: "images/abc.jpg"), e o `next/image` exige que caminhos relativos
 * comecem com "/" ou sejam URLs absolutas — sem isso ele lança
 * "Failed to parse src". URLs absolutas (ex.: URLs legadas do Cloudinary
 * em dados antigos) e caminhos que já começam com "/" passam como estão.
 */
export function resolveImageUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("/")
  ) {
    return url;
  }
  return `/${url}`;
}
