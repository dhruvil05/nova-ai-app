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
}

/** Android only, and null on a build made before this module was added. */
export const NovaDocs = requireOptionalNativeModule<NovaDocsModule>('NovaDocs');
