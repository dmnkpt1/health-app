// Мініфікована legacy-збірка pdf.js не має власних типів; API той самий, що в 'pdfjs-dist'.
declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' {
  const pdfjs: typeof import('pdfjs-dist');
  export = pdfjs;
}
