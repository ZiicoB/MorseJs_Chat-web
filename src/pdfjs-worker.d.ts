// O pdf.js não traz tipos para o arquivo do worker; só o WorkerMessageHandler interessa.
declare module 'pdfjs-dist/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}
