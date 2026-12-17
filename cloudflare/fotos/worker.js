// Firgo - servidor de fotos en Cloudflare (Worker + R2).
//
// Las fotos viven en el bucket R2 "firgo-fotos" con la misma ruta que tenian
// en Supabase (v2/<nombre>.jpg y v2/<nombre>_thumb.jpg). Las URLs publicas
// conservan el pedazo "/product-images/" para que lib/photos.js siga
// funcionando igual:  https://<worker>/product-images/v2/<nombre>.jpg
//
// Rutas:
//   GET    /product-images/<ruta>      -> la foto (publica, cache de 1 ano)
//   PUT    /product-images/<ruta>      -> subir una foto        (pide clave)
//   POST   /api/entrar                 -> comprobar la clave     (pide clave)
//   POST   /api/borrar  {paths:[...]}  -> borrar fotos           (pide clave)
//   GET    /api/uso                    -> peso de cada archivo   (pide clave)
//   GET    /api/precios-respaldo       -> copia de los precios tachados (pide clave)
//   PUT    /api/precios-respaldo       -> guardar esa copia      (pide clave)
//
// La clave del admin es un "secret" del worker (wrangler secret put CLAVE_ADMIN):
// no esta en el codigo ni en el JS publico de la web. Llega en el
// encabezado X-Firgo-Clave.

const PREFIJO = '/product-images/';
const MAX_BYTES = 15 * 1024 * 1024; // ninguna foto deberia pesar mas de 15 MB

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, PUT, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Firgo-Clave',
  'Access-Control-Max-Age': '86400',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS },
  });
}

// Compara la clave sin filtrar informacion por el tiempo de respuesta.
async function claveValida(request, env) {
  const dada = request.headers.get('X-Firgo-Clave') || '';
  const real = env.CLAVE_ADMIN || '';
  if (!real) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(dada)),
    crypto.subtle.digest('SHA-256', enc.encode(real)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

// Solo se aceptan rutas normales dentro de v2/ (nada de "..", ni otras carpetas).
function rutaValida(ruta) {
  return /^v2\/[A-Za-z0-9._-]+\.jpg$/.test(ruta);
}

async function servirFoto(request, env, ctx, ruta) {
  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).toString(), { method: 'GET' });
  let resp = await cache.match(cacheKey);
  if (resp) return request.method === 'HEAD' ? new Response(null, resp) : resp;

  const obj = await env.FOTOS.get(ruta);
  if (!obj) return new Response('No existe', { status: 404, headers: CORS });

  const headers = new Headers(CORS);
  obj.writeHttpMetadata(headers);
  headers.set('Content-Type', 'image/jpeg');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('ETag', obj.httpEtag);
  headers.set('Content-Length', String(obj.size));
  resp = new Response(obj.body, { headers });
  ctx.waitUntil(cache.put(cacheKey, resp.clone()));
  return request.method === 'HEAD' ? new Response(null, resp) : resp;
}

async function listarUso(env) {
  const sizes = {};
  let cursor;
  do {
    const r = await env.FOTOS.list({ prefix: 'v2/', cursor, limit: 1000 });
    r.objects.forEach((o) => (sizes[o.key] = o.size));
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return sizes;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const metodo = request.method;

    if (metodo === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    // Fotos publicas
    if (url.pathname.startsWith(PREFIJO)) {
      const ruta = decodeURIComponent(url.pathname.slice(PREFIJO.length));
      if (!rutaValida(ruta)) return new Response('Ruta no valida', { status: 400, headers: CORS });

      if (metodo === 'GET' || metodo === 'HEAD') return servirFoto(request, env, ctx, ruta);

      if (metodo === 'PUT') {
        if (!(await claveValida(request, env))) return json({ error: 'Clave incorrecta' }, 401);
        const largo = Number(request.headers.get('Content-Length') || 0);
        if (largo > MAX_BYTES) return json({ error: 'Foto demasiado pesada' }, 413);
        await env.FOTOS.put(ruta, request.body, {
          httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' },
        });
        return json({ ok: true, url: url.origin + PREFIJO + ruta });
      }
      return new Response('Metodo no permitido', { status: 405, headers: CORS });
    }

    // API del admin: todo pide clave
    if (url.pathname.startsWith('/api/')) {
      if (!(await claveValida(request, env))) return json({ error: 'Clave incorrecta' }, 401);

      if (url.pathname === '/api/entrar' && metodo === 'POST') return json({ ok: true });

      if (url.pathname === '/api/uso' && metodo === 'GET') return json({ sizes: await listarUso(env) });

      // Copia de los precios antes de "Quitar precios tachados", para poder
      // restaurarlos. Se guarda en R2 fuera de v2/ (no cuenta como foto).
      if (url.pathname === '/api/precios-respaldo') {
        const clave = 'config/precios-respaldo.json';
        if (metodo === 'GET') {
          const obj = await env.FOTOS.get(clave);
          return json(obj ? await obj.json() : null);
        }
        if (metodo === 'PUT') {
          const body = await request.text();
          if (body.length > 1024 * 1024) return json({ error: 'Respaldo demasiado grande' }, 413);
          JSON.parse(body); // que sea JSON valido
          await env.FOTOS.put(clave, body, { httpMetadata: { contentType: 'application/json' } });
          return json({ ok: true });
        }
      }

      if (url.pathname === '/api/borrar' && metodo === 'POST') {
        const body = await request.json().catch(() => ({}));
        const paths = (Array.isArray(body.paths) ? body.paths : []).filter(rutaValida);
        if (paths.length > 0) await env.FOTOS.delete(paths);
        // Se saca tambien del cache para que deje de verse de inmediato.
        await Promise.all(paths.map((p) => caches.default.delete(url.origin + PREFIJO + p)));
        return json({ ok: true, borradas: paths.length });
      }
    }

    return new Response('Firgo fotos', { status: 404, headers: CORS });
  },
};
