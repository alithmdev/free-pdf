// Every word the app says, in Spanish.
const s = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
export default {
  add: 'Agregar archivos', undo: 'Deshacer', redo: 'Rehacer', save: 'Guardar PDF', other: 'Más formas de guardar', choose: 'Elegir archivos',
  pageOf: (n, all, name) => `Página ${n} de ${all}, de ${name}`, chosen: (n) => s(n, 'página elegida', 'páginas elegidas'), all: (n) => s(n, 'página'),
  open: 'Escribir o firmar', left: 'Girar a la izquierda', right: 'Girar a la derecha', copy: 'Copiar', remove: 'Quitar', earlier: 'Mover antes', later: 'Mover después', none: 'No elegir ninguna', every: 'Elegir todas',
  range: 'Elige páginas, por ejemplo 1-3, 5', rangeShort: 'Páginas 1-3, 5', badRange: (n) => `Escribe números de página del 1 al ${n}, por ejemplo 1-3, 5`,
  reading: (name) => `Abriendo ${name}`, making: (n, all) => `Página ${n} de ${all}`, preparing: 'Preparando tu archivo', saved: (name, size) => `${name} está listo, ${size}`,
  locked: (name) => `${name} está protegido de una forma que Free PDF no puede abrir. Ábrelo en tu navegador o programa de PDF, imprímelo como un PDF nuevo y agrega ese.`,
  owner: (name) => `El dueño de ${name} no permite cambiarlo ni imprimirlo, así que no se puede agregar.`, skipped: (name) => `${name} no se agregó.`,
  limits: (name) => `El dueño de ${name} puso algunos límites. El PDF que guardes no los tendrá.`,
  hadPassword: (name) => `${name} tenía contraseña. El PDF que guardes no la tendrá.`,
  lock: { title: 'Este archivo tiene contraseña', label: (name) => `Contraseña de ${name}`, show: 'Mostrar', hide: 'Ocultar', open: 'Abrir', skip: 'Omitir este archivo', wrong: 'Esa contraseña no abre este archivo. Intenta otra vez.' },
  broken: (name) => `No se puede abrir ${name}. Puede estar dañado o incompleto.`, unknown: (name) => `${name} no es un PDF ni una foto.`, empty: (name) => `${name} está vacío.`,
  extras: (name, x) => `El PDF que guardes no tendrá ${[x.marks && 'los marcadores', x.files && 'los archivos adjuntos'].filter(Boolean).join(' ni ')} de ${name}. Sus páginas sí.`,
  hidden: (n) => `Se quitaron la ubicación y otros datos ocultos de ${s(n, 'foto')}.`, failed: 'No se pudo crear el archivo. Tus páginas siguen aquí. Intenta otra vez sin la última página que agregaste.',
  menu: { title: 'Guardar', paper: 'Papel para las fotos', letter: 'Carta', a4: 'A4', photo: 'Como la foto', numbers: 'Números de página', noNumbers: 'Ninguno', small: 'Archivo más pequeño', smallHint: 'Las fotos se guardan con menos puntos. El texto sigue nítido.', one: 'Un PDF con todas las páginas', only: (n) => (n === 1 ? 'Solo la página elegida' : `Solo las ${n} páginas elegidas`), split: 'Cada página en su propio PDF', pictures: 'Páginas como imágenes (JPG)', close: 'Cerrar' },
  write: { title: (n) => `Página ${n}`, text: 'Texto', sign: 'Firma', date: 'Fecha', check: 'Marca', done: 'Listo', before: 'Página anterior', after: 'Página siguiente', bigger: 'Más grande', smaller: 'Más pequeño', remove: 'Quitar', hint: 'Elige qué agregar y luego toca la página.', place: 'Ahora toca dónde va.', color: 'Color', black: 'Tinta negra', blue: 'Tinta azul', red: 'Tinta roja', textLabel: 'Texto en la página', move: 'Mover. También puedes usar las flechas del teclado.' },
  sign: { title: 'Tu firma', hint: 'Firma aquí con el dedo, un lápiz digital o el mouse.', type: 'O escribe tu nombre', use: 'Usar', clear: 'Borrar', cancel: 'Cancelar' },
  numberOf: (n, all) => `${n} de ${all}`,
  file: { pages: 'páginas', more: (n) => ` y ${n} más`, chosen: ', páginas elegidas', fresh: ', nuevo' },
  leave: 'Páginas', offline: 'Ya funciona sin internet',
}
