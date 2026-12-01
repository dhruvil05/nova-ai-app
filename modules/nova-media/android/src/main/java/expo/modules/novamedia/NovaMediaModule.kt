package expo.modules.novamedia

import android.content.ContentUris
import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.MediaStore
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Reads songs and their tags from Android itself: the MediaStore index for
 * songs on the phone, and MediaMetadataRetriever for files imported into Nova.
 * expo-media-library doesn't expose artist or album for audio.
 */
class NovaMediaModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("NovaMedia")

    // Every song in Android's media index (not ringtones or recordings), with the tags Android has read.
    AsyncFunction<List<Map<String, Any?>>>("listSongs") {
      val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
      val projection = arrayOf(
        MediaStore.Audio.Media._ID,
        MediaStore.Audio.Media.TITLE,
        MediaStore.Audio.Media.DISPLAY_NAME,
        MediaStore.Audio.Media.ARTIST,
        MediaStore.Audio.Media.ALBUM,
        MediaStore.Audio.Media.DURATION
      )
      val songs = mutableListOf<Map<String, Any?>>()
      context.contentResolver.query(
        collection,
        projection,
        "${MediaStore.Audio.Media.IS_MUSIC} != 0",
        null,
        null
      )?.use { cursor ->
        val idColumn = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
        val titleColumn = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
        val nameColumn = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME)
        val artistColumn = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
        val albumColumn = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
        val durationColumn = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
        while (cursor.moveToNext()) {
          val uri = ContentUris.withAppendedId(collection, cursor.getLong(idColumn))
          songs.add(
            mapOf(
              "uri" to uri.toString(),
              "title" to (tag(cursor.getString(titleColumn)) ?: cursor.getString(nameColumn) ?: "Unknown"),
              "artist" to tag(cursor.getString(artistColumn)),
              "album" to tag(cursor.getString(albumColumn)),
              "durationMs" to cursor.getLong(durationColumn).takeIf { it > 0 }?.toDouble()
            )
          )
        }
      }
      songs
    }

    // The tags inside one audio file, such as an imported song. Missing tags come back as null.
    AsyncFunction("readTags") { uri: String ->
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, Uri.parse(uri))
        mapOf(
          "title" to tag(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)),
          "artist" to tag(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)),
          "album" to tag(retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)),
          "durationMs" to retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()
        )
      } catch (e: Exception) {
        mapOf<String, Any?>("title" to null, "artist" to null, "album" to null, "durationMs" to null)
      } finally {
        try {
          retriever.release()
        } catch (e: Exception) {
          // Nothing to clean up.
        }
      }
    }
  }

  /** A tag's text, or null when it's empty or Android's "<unknown>" placeholder. */
  private fun tag(value: String?): String? =
    value?.trim()?.takeIf { it.isNotEmpty() && it != MediaStore.UNKNOWN_STRING }
}
