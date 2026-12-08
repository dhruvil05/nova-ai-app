import { requireOptionalNativeModule } from 'expo';

export interface ExtractedText {
  text: string;
  /** Page count, for PDFs. */
  pages: number | null;
  /** Why no text could be read, such as a password-protected PDF. */
  error: string | null;
}

interface NovaDocsModule {
  /** The text inside a PDF or Word (.docx) file, read on a background thread. */
  extractText(uri: string, kind: 'pdf' | 'docx'): Promise<ExtractedText>;
  /** OCR on the phone (ML Kit): the text in a photo, or in a scanned PDF's page images. Missing on builds before v0.6.0. */
  recognizeText?(uri: string, kind: 'pdf' | 'image'): Promise<ExtractedText>;
}

/** Android only, and null on a build made before this module was added. */
export const NovaDocs = requireOptionalNativeModule<NovaDocsModule>('NovaDocs');
