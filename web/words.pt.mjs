// Every word the app says, in Portuguese, the way it is written in Brazil.
const s = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)
export default {
  add: 'Adicionar arquivos', undo: 'Desfazer', redo: 'Refazer', save: 'Salvar PDF', other: 'Mais formas de salvar', choose: 'Escolher arquivos',
  pageOf: (n, all, name) => `Página ${n} de ${all}, de ${name}`, chosen: (n) => s(n, 'página escolhida', 'páginas escolhidas'), all: (n) => s(n, 'página'),
  open: 'Escrever ou assinar', left: 'Girar para a esquerda', right: 'Girar para a direita', copy: 'Copiar', remove: 'Remover', earlier: 'Mover para antes', later: 'Mover para depois', none: 'Desmarcar todas', every: 'Escolher todas',
  range: 'Escolha páginas, por exemplo 1-3, 5', rangeShort: 'Páginas 1-3, 5', badRange: (n) => `Escreva números de página de 1 a ${n}, por exemplo 1-3, 5`,
  reading: (name) => `Abrindo ${name}`, making: (n, all) => `Página ${n} de ${all}`, preparing: 'Preparando seu arquivo', saved: (name, size) => `${name} está pronto, ${size}`,
  locked: (name) => `${name} está protegido de um jeito que o Free PDF não consegue abrir. Abra no navegador ou no seu programa de PDF, imprima como um novo PDF e adicione esse.`,
  owner: (name) => `O dono de ${name} não permite alterar nem imprimir, por isso não dá para adicionar o arquivo.`, skipped: (name) => `${name} não foi adicionado.`,
  limits: (name) => `O dono de ${name} definiu alguns limites. O PDF que você salvar não terá esses limites.`,
  hadPassword: (name) => `${name} tinha senha. O PDF que você salvar não terá.`,
  lock: { title: 'Este arquivo tem senha', label: (name) => `Senha de ${name}`, show: 'Mostrar', hide: 'Ocultar', open: 'Abrir', skip: 'Pular este arquivo', wrong: 'Essa senha não abre este arquivo. Tente de novo.' },
  broken: (name) => `Não foi possível abrir ${name}. O arquivo pode estar danificado ou incompleto.`, unknown: (name) => `${name} não é um PDF nem uma foto.`, empty: (name) => `${name} está vazio.`,
  extras: (name) => `Os anexos de ${name} não vão para o PDF que você salvar. As páginas vão.`,
  hidden: (n) => `A localização e outros dados ocultos foram removidos de ${s(n, 'foto')}.`, failed: 'Não foi possível criar o arquivo. Suas páginas continuam aqui. Tente de novo sem a última página que você adicionou.',
  menu: { title: 'Salvar', paper: 'Papel para as fotos', letter: 'Carta', a4: 'A4', photo: 'Como a foto', numbers: 'Números de página', noNumbers: 'Nenhum', small: 'Arquivo menor', smallHint: 'As fotos ficam com menos pontos. O texto continua nítido.', one: 'Um PDF com todas as páginas', only: (n) => (n === 1 ? 'Só a página escolhida' : `Só as ${n} páginas escolhidas`), split: 'Cada página em um PDF separado', pictures: 'Páginas como imagens (JPG)', close: 'Fechar' },
  write: { title: (n) => `Página ${n}`, text: 'Texto', sign: 'Assinatura', date: 'Data', check: 'Visto', done: 'Pronto', before: 'Página anterior', after: 'Próxima página', bigger: 'Maior', smaller: 'Menor', remove: 'Remover', hint: 'Escolha o que adicionar e depois toque na página.', place: 'Agora toque no lugar certo.', color: 'Cor', black: 'Tinta preta', blue: 'Tinta azul', red: 'Tinta vermelha', textLabel: 'Texto na página', move: 'Mover. As setas do teclado também funcionam.' },
  sign: { title: 'Sua assinatura', hint: 'Assine aqui com o dedo, uma caneta digital ou o mouse.', type: 'Ou digite seu nome', use: 'Usar', clear: 'Limpar', cancel: 'Cancelar' },
  numberOf: (n, all) => `${n} de ${all}`,
  file: { pages: 'páginas', more: (n) => ` e mais ${n}`, chosen: ', páginas escolhidas', fresh: ', novo' },
  leave: 'Páginas', offline: 'Já funciona sem internet',
}
