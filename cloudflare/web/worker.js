// Firgo - la web en Cloudflare (Worker + paginas fijas).
//
// Casi todo lo sirve Cloudflare directo desde la carpeta out/ (el export de
// Next): catalogo, admin, CSS y JS. Este worker solo corre para /p/<id>, la
// pagina de un producto: toma out/producto.html y le pone el nombre, precio y
// foto del producto en las etiquetas de vista previa, para que el link se vea
// bien al compartirlo por WhatsApp o Instagram.
//
// Secrets del worker: SUPABASE_URL y SUPABASE_KEY (la clave anonima, la misma
// que usa el JS publico de la web; no va en el repo).

function limpiarNombre(nombre) {
  return (nombre || '').replace(/\*\*/g, '').replace(/\*/g, '');
}

// Igual que thumbUrl en lib/photos.js: la miniatura pesa ~150 KB y WhatsApp
// suele no mostrar la imagen si es muy pesada.
function thumbUrl(url) {
  if (!url || url.indexOf('/product-images/v2/') === -1 || /_thumb\.jpg$/i.test(url)) return url;
  return url.replace(/\.jpg$/i, '_thumb.jpg');
}

async function buscarProducto(env, id) {
  if (!/^[A-Za-z0-9-]+$/.test(id)) return null;
  const url = env.SUPABASE_URL + '/rest/v1/products?select=name,price,medidas,image_urls&id=eq.' + id;
  const resp = await fetch(url, {
    headers: { apikey: env.SUPABASE_KEY, Authorization: 'Bearer ' + env.SUPABASE_KEY },
    cf: { cacheTtl: 60, cacheEverything: true },
  });
  if (!resp.ok) return null;
  const filas = await resp.json();
  return filas[0] || null;
}

class PonerContenido {
  constructor(valor) {
    this.valor = valor;
  }
  element(el) {
    if (this.valor === undefined) el.remove();
    else el.setAttribute('content', this.valor);
  }
}

class PonerTitulo {
  constructor(valor) {
    this.valor = valor;
  }
  element(el) {
    el.setInnerContent(this.valor);
  }
}

async function paginaProducto(request, env) {
  const url = new URL(request.url);
  const id = decodeURIComponent(url.pathname.split('/')[2] || '');
  const [pagina, p] = await Promise.all([
    env.ASSETS.fetch(new Request(new URL('/producto', url), request)),
    buscarProducto(env, id).catch(() => null),
  ]);
  if (!p) return pagina;

  const nombre = limpiarNombre(p.name);
  const precio = 'S/ ' + p.price;
  const foto = p.image_urls && p.image_urls[0] ? thumbUrl(p.image_urls[0]) : undefined;

  const resp = new HTMLRewriter()
    .on('title', new PonerTitulo(nombre + ' - Firgo'))
    .on('meta[name="description"]', new PonerContenido(precio + (p.medidas ? ' - ' + p.medidas : '')))
    .on('meta[property="og:title"]', new PonerContenido(nombre))
    .on('meta[property="og:description"]', new PonerContenido(precio))
    .on('meta[property="og:url"]', new PonerContenido(url.origin + url.pathname))
    .on('meta[property="og:image"]', new PonerContenido(foto))
    .on('meta[property="og:image:width"]', new PonerContenido(undefined))
    .on('meta[property="og:image:height"]', new PonerContenido(undefined))
    .on('meta[name="twitter:title"]', new PonerContenido(nombre))
    .on('meta[name="twitter:description"]', new PonerContenido(precio))
    .on('meta[name="twitter:image"]', new PonerContenido(foto))
    .transform(pagina);

  const headers = new Headers(resp.headers);
  headers.set('Cache-Control', 'public, max-age=60');
  return new Response(resp.body, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/p/')) return paginaProducto(request, env);
    return env.ASSETS.fetch(request);
  },
};
