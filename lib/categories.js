// Nombres de categoria que se muestran distinto a como estan guardados en la
// base. La clave publica de Supabase deja crear categorias pero no
// renombrarlas, asi que el cambio de nombre se hace aqui. El id no cambia:
// la web usa 'sale' para saber que productos llevan descuento (% OFF).
// Para volver a SALE, borrar la linea de 'sale'.
const NOMBRES = {
  sale: 'CYBER',
};

export function conNombre(cat) {
  return NOMBRES[cat.id] ? { ...cat, label: NOMBRES[cat.id] } : cat;
}
