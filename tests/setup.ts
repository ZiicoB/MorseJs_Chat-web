// O jsdom não desenha em canvas: getContext devolve null (sem o aviso "Not implemented"),
// e as partículas do conteúdo oculto simplesmente não são criadas.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
