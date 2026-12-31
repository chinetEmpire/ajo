declare module "pdfmake" {
  import type { BufferOptions, TCreatedPdf, TDocumentDefinitions, TFontDictionary } from "pdfmake/interfaces";

  const pdfmake: {
    createPdf(definitions: TDocumentDefinitions, options?: BufferOptions): TCreatedPdf;
    setFonts(fonts: TFontDictionary): void;
    setUrlAccessPolicy(callback: ((url: string) => boolean) | undefined): void;
    setLocalAccessPolicy(callback: ((path: string) => boolean) | undefined): void;
  };

  export default pdfmake;
}
