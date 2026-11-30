// Nombres de categoria que se muestran distinto a como estan guardados en la
// base. La clave publica de Supabase deja crear categorias pero no
// renombrarlas, asi que el cambio de nombre se hace aqui. El id no cambia:
// la web usa 'sale' para saber que productos llevan descuento (% OFF).
// Para volver a SALE, borrar la linea de 'sale'.
const NOMBRES = {
  sale: 'CYBER',
};

// Banner negro de la portada (debajo del logo, encima del buscador). Al
// tocarlo filtra la categoria indicada. Solo sale si esa categoria existe.
// Para quitarlo: BANNER = null.
export const BANNER = {
  titulo: 'Cyber Days',
  boton: 'Ver ofertas \u2192',
  categoria: 'sale',
};

export function conNombre(cat) {
  return NOMBRES[cat.id] ? { ...cat, label: NOMBRES[cat.id] } : cat;
}
