import type { ShippingData } from '../types/admin';

/**
 * Datos de envío tal como los guarda la tienda (ver lib/shipping-data.ts del backend).
 *
 * Los pedidos viejos pueden traer las claves antiguas («address», «zip»): se
 * aceptan también para no dejar ninguna dirección en blanco.
 */
export function direccionEntrega(d: ShippingData | undefined | null) {
  const calle = (d?.address1 || d?.address || '').trim();
  const cp = (d?.postcode || d?.zip || '').trim();
  const ciudad = (d?.city || '').trim();
  const provincia = (d?.province || '').trim();
  const nif = (d?.nif || '').trim();
  return {
    calle,
    cp,
    ciudad,
    provincia,
    nif,
    /** Sin calle no se puede enviar: hay que preguntar al cliente. */
    faltaCalle: !calle,
    linea1: [calle].filter(Boolean).join(''),
    linea2: [cp, ciudad].filter(Boolean).join(' - '),
  };
}
