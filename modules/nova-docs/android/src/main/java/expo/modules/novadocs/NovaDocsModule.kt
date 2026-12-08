package expo.modules.novadocs

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.util.Xml
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.xmlpull.v1.XmlPullParser
import java.io.InputStream
import java.util.zip.ZipInputStream

/**
 * Reads the text out of PDF and Word (DOCX) files so the AI can read them
 * (spec §10.3). Runs on the module's background queue, so a long document
 * doesn't freeze the app.
 */
class NovaDocsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var pdfBoxReady = false
  private val latin: TextRecognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }
  private val devanagari: TextRecognizer by lazy { TextRecognition.getClient(DevanagariTextRecognizerOptions.Builder().build()) }

  override fun definition() = ModuleDefinition {
    Name("NovaDocs")

    // Returns { text, pages, error }. A problem comes back as `error` with text empty, never as a throw.
    AsyncFunction("extractText") { uri: String, kind: String ->
      try {
        when (kind) {
          "pdf" -> pdfText(uri)
          "docx" -> docxText(uri)
          else -> result(error = "Nova can't read text from this kind of file.")
        }
      } catch (e: InvalidPasswordException) {
        result(error = "This PDF is password-protected.")
      } catch (e: OutOfMemoryError) {
        result(error = "This file is too large to read on this phone.")
      } catch (e: Exception) {
        result(error = "Couldn't read this file: ${e.message ?: e.javaClass.simpleName}")
      }
    }

    // OCR on the phone: the text in a photo, or in the page images of a scanned PDF. Same { text, pages, error } shape.
    AsyncFunction("recognizeText") { uri: String, kind: String ->
      try {
        when (kind) {
          "pdf" -> scannedPdfText(uri)
          "image" -> result(text = recognize(InputImage.fromFilePath(context, Uri.parse(uri))))
          else -> result(error = "Nova can't read text from this kind of file.")
        }
      } catch (e: SecurityException) {
        result(error = "This PDF is password-protected.")
      } catch (e: OutOfMemoryError) {
        result(error = "This file is too large to read on this phone.")
      } catch (e: Exception) {
        result(error = "Couldn't read the text in this file: ${e.message ?: e.javaClass.simpleName}")
      }
    }
  }

  /**
   * Runs both recognisers and keeps the one that read more letters: the
   * Latin model reads English, the Devanagari one Hindi (and the English in it).
   * shortcut: one script per image; a page mixing both keeps the better half. Upgrade by merging blocks if users need it.
   */
  private fun recognize(image: InputImage): String {
    val english = Tasks.await(latin.process(image)).text
    val hindi = Tasks.await(devanagari.process(image)).text
    val letters = { s: String -> s.count { it.isLetter() } }
    return if (letters(hindi) > letters(english)) hindi else english
  }

  /** Renders each page of a PDF to an image and reads it, up to MAX_OCR_PAGES pages. */
  private fun scannedPdfText(uri: String): Map<String, Any?> {
    val descriptor = context.contentResolver.openFileDescriptor(Uri.parse(uri), "r") ?: throw Exception("the file could not be opened")
    descriptor.use {
      PdfRenderer(it).use { renderer ->
        val text = StringBuilder()
        val count = renderer.pageCount
        for (index in 0 until minOf(count, MAX_OCR_PAGES)) {
          renderer.openPage(index).use { page ->
            // About 200 dpi, enough for ML Kit, capped so a poster-sized page doesn't run out of memory.
            val scale = minOf(200f / 72f, MAX_SIDE / maxOf(page.width, page.height).toFloat())
            val bitmap = Bitmap.createBitmap((page.width * scale).toInt(), (page.height * scale).toInt(), Bitmap.Config.ARGB_8888)
            try {
              bitmap.eraseColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              if (text.isNotEmpty()) text.append("\n\n")
              text.append(recognize(InputImage.fromBitmap(bitmap, 0)))
            } finally {
              bitmap.recycle()
            }
          }
        }
        val note = if (count > MAX_OCR_PAGES) "\n\n[Nova read the first $MAX_OCR_PAGES of $count pages.]" else ""
        return result(text = text.toString() + note, pages = count)
      }
    }
  }

  companion object {
    private const val MAX_OCR_PAGES = 100
    private const val MAX_SIDE = 3000f
  }

  private fun result(text: String = "", pages: Int? = null, error: String? = null): Map<String, Any?> =
    mapOf("text" to text, "pages" to pages?.toDouble(), "error" to error)

  private fun open(uri: String): InputStream =
    context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw Exception("the file could not be opened")

  private fun pdfText(uri: String): Map<String, Any?> {
    if (!pdfBoxReady) {
      PDFBoxResourceLoader.init(context)
      pdfBoxReady = true
    }
    open(uri).use { stream ->
      PDDocument.load(stream).use { document ->
        val stripper = PDFTextStripper()
        // Keep words in reading order on pages with columns or odd layouts.
        stripper.setSortByPosition(true)
        return result(text = stripper.getText(document), pages = document.numberOfPages)
      }
    }
  }

  /** A .docx is a zip; its text is in word/document.xml, inside <w:t> tags, with paragraphs as <w:p>. */
  private fun docxText(uri: String): Map<String, Any?> {
    open(uri).use { stream ->
      ZipInputStream(stream).use { zip ->
        var entry = zip.nextEntry
        while (entry != null) {
          if (entry.name == "word/document.xml") return result(text = documentXmlText(zip))
          entry = zip.nextEntry
        }
      }
    }
    return result(error = "This doesn't look like a Word document.")
  }

  private fun documentXmlText(input: InputStream): String {
    val parser = Xml.newPullParser()
    parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
    parser.setInput(input, "UTF-8")
    val text = StringBuilder()
    var inText = false
    var event = parser.eventType
    while (event != XmlPullParser.END_DOCUMENT) {
      when (event) {
        XmlPullParser.START_TAG -> when (parser.name) {
          "w:t" -> inText = true
          "w:tab" -> text.append('\t')
          "w:br", "w:cr" -> text.append('\n')
        }
        XmlPullParser.END_TAG -> when (parser.name) {
          "w:t" -> inText = false
          "w:p" -> text.append('\n')
        }
        XmlPullParser.TEXT -> if (inText) text.append(parser.text)
      }
      event = parser.next()
    }
    return text.toString()
  }
}
