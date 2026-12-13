'use client';

// Pagina de un producto. La direccion publica es /p/<id>: el worker de la web
// (cloudflare/web/worker.js) sirve esta pagina para esas rutas y le pone el
// titulo, precio y foto en las etiquetas de vista previa (WhatsApp, Instagram).
// Aqui se lee el id de la direccion y se cargan los datos desde Supabase.

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import ProductGallery from './ProductGallery';

function idDeLaDireccion() {
  const m = window.location.pathname.match(/^\/p\/([^/]+)/);
  if (m) return decodeURIComponent(m[1]);
  return new URLSearchParams(window.location.search).get('id');
}

export default function ProductPage() {
  const [p, setP] = useState(undefined); // undefined = cargando, null = no existe

  useEffect(() => {
    const id = idDeLaDireccion();
    if (!id) {
      setP(null);
      return;
    }
    supabase
      .from('products')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        setP(data || null);
        if (data) document.title = data.name.replace(/\*\*/g, '').replace(/\*/g, '') + ' - Firgo';
      });
  }, []);

  const logo = (
    <div className="logo-band" style={{ padding: '18px 0', textAlign: 'center' }}>
      <a href="/" style={{ textDecoration: 'none' }}>
        <h1 className="logo" style={{ fontSize: 48 }}>FIRGO</h1>
      </a>
    </div>
  );

  if (p === undefined) {
    return (
      <div className="wrap">
        {logo}
        <div className="body-content" style={{ maxWidth: 480, margin: '0 auto' }}>
          <p style={{ opacity: 0.6 }}>Cargando...</p>
        </div>
      </div>
    );
  }

  if (!p) {
    return (
      <div className="wrap">
        <div className="body-content">
          <p>Producto no encontrado.</p>
          <a href="/">Volver al catalogo</a>
        </div>
      </div>
    );
  }

  const plainName = p.name.replace(/\*\*/g, '').replace(/\*/g, '');
  const waMsg = encodeURIComponent('Hola! Me interesa: ' + plainName + ' - S/ ' + p.price);
  const hasDiscount = p.original_price && Number(p.original_price) > Number(p.price);

  return (
    <div className="wrap">
      {logo}
      <div className="body-content" style={{ maxWidth: 480, margin: '0 auto' }}>
        {p.image_urls && p.image_urls.length > 0 && (
          <ProductGallery images={p.image_urls} alt={plainName} />
        )}
        <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>{plainName}</h2>
        {p.description && <p style={{ color: '#666', marginBottom: 10 }}>{p.description}</p>}
        <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--fg)', marginBottom: 6 }}>
          {hasDiscount && (
            <span style={{ textDecoration: 'line-through', color: '#999', fontSize: 16, marginRight: 8 }}>
              {'S/ ' + p.original_price}
            </span>
          )}
          {'S/ ' + p.price}
        </div>
        {p.medidas && <p style={{ color: '#888', fontSize: 13, marginBottom: 16 }}>{p.medidas}</p>}
        {p.sold ? (
          <div style={{ background: '#999', color: '#fff', padding: 12, borderRadius: 10, textAlign: 'center', fontWeight: 700 }}>
            VENDIDO
          </div>
        ) : (
          <a
            href={'https://wa.me/51994859150?text=' + waMsg}
            target="_blank"
            rel="noreferrer"
            className="whatsapp-btn"
            style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }}
          >
            Contactar por WhatsApp
          </a>
        )}
        <p style={{ marginTop: 20 }}>
          <a href="/" style={{ color: 'var(--fg)', fontWeight: 600 }}>Ver todo el catalogo</a>
        </p>
      </div>
    </div>
  );
}
