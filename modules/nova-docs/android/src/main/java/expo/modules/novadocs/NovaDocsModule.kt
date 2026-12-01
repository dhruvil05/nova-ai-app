package expo.modules.novadocs

import android.content.Context
import android.net.Uri
import android.util.Xml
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
