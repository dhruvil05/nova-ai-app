package expo.modules.wakeword

import ai.picovoice.eagle.Eagle
import ai.picovoice.eagle.EagleActivationException
import ai.picovoice.eagle.EagleActivationLimitException
import ai.picovoice.eagle.EagleActivationRefusedException
import ai.picovoice.eagle.EagleActivationThrottledException
import ai.picovoice.eagle.EagleProfile
import ai.picovoice.eagle.EagleProfiler
import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.net.Uri
import androidx.core.content.ContextCompat
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Voice ID with Picovoice Eagle, all on the phone: learning the owner's
 * voice once (enrollment), then scoring how much a recorded request sounds
 * like them. The voice profile is kept in the app's no-backup folder, so it
 * never leaves the phone in a backup.
 */
object VoiceId {
  /** Enrollment gives up after this long without reaching 100%. */
  private const val ENROLL_TIMEOUT_MS = 120_000L

  fun profileFile(context: Context) = File(context.noBackupFilesDir, "voice-id.eagle")

  fun hasProfile(context: Context) = profileFile(context).isFile

  fun deleteProfile(context: Context) {
    profileFile(context).delete()
  }

  fun describe(error: Throwable): String = when (error) {
    is EagleActivationLimitException ->
      "This Picovoice AccessKey has reached its device limit. Check the Picovoice Console."
    is EagleActivationRefusedException ->
      "Picovoice refused this AccessKey for Voice ID. Check that your plan includes Eagle Speaker Recognition in the Picovoice Console."
    is EagleActivationThrottledException ->
      "Picovoice is limiting AccessKey checks right now. Try again in a while."
    is EagleActivationException ->
      "The Picovoice AccessKey couldn't be checked. Make sure the phone is online, then try again."
    else -> "Voice ID stopped: ${error.message ?: error.javaClass.simpleName}"
  }

  /**
   * How much the speech in a 16-bit mono WAV file sounds like the owner,
   * from 0 to 1, or null if there wasn't enough speech to tell.
   */
  fun verify(context: Context, accessKey: String, wavPath: String): Double? {
    val profileBytes = profileFile(context).takeIf { it.isFile }?.readBytes()
      ?: throw IllegalStateException("Voice ID isn't set up.")
    // A fresh engine each time, so one request's audio never colours the next.
    val eagle = Eagle.Builder().setAccessKey(accessKey).build(context)
    val profile = EagleProfile(profileBytes)
    try {
      val pcm = readWav(wavPath, eagle.sampleRate)
      val chunk = eagle.minProcessSamples
      val scores = mutableListOf<Float>()
      var start = 0
      while (start + chunk <= pcm.size) {
        eagle.process(pcm.copyOfRange(start, start + chunk), arrayOf(profile))?.let { scores.add(it[0]) }
        start += chunk
      }
      return if (scores.isEmpty()) null else scores.average()
    } finally {
      profile.delete()
      eagle.delete()
    }
  }

  /** The samples of a 16-bit PCM WAV file, first channel only. */
  private fun readWav(path: String, sampleRate: Int): ShortArray {
    val file = File(Uri.parse(path).path ?: path)
    val bytes = ByteBuffer.wrap(file.readBytes()).order(ByteOrder.LITTLE_ENDIAN)
    fun tag(at: Int) = String(ByteArray(4) { bytes.get(at + it) }, Charsets.US_ASCII)
    require(bytes.limit() >= 12 && tag(0) == "RIFF" && tag(8) == "WAVE") { "The recording isn't a WAV file." }
    var channels = 1
    var bits = 16
    var rate = sampleRate
    var at = 12
    while (at + 8 <= bytes.limit()) {
      val id = tag(at)
      val size = bytes.getInt(at + 4)
      val body = at + 8
      if (id == "fmt ") {
        channels = bytes.getShort(body + 2).toInt()
        rate = bytes.getInt(body + 4)
        bits = bytes.getShort(body + 14).toInt()
      } else if (id == "data") {
        require(bits == 16) { "The recording isn't 16-bit audio." }
        require(rate == sampleRate) { "The recording is at $rate Hz; Voice ID needs $sampleRate Hz." }
        val end = minOf(bytes.limit(), body + size)
        val frames = (end - body) / (2 * channels)
        return ShortArray(frames) { bytes.getShort(body + it * 2 * channels) }
      }
      // Chunks are padded to an even length.
      at = body + size + (size and 1)
    }
    throw IllegalArgumentException("The recording has no audio.")
  }

  /** Records the owner speaking until Eagle has learned their voice. One at a time. */
  class Enrollment(
    private val context: Context,
    private val accessKey: String,
    private val onProgress: (Double) -> Unit,
    /** saved: the profile was written. Neither saved nor an error: it was stopped. */
    private val onDone: (saved: Boolean, error: String?) -> Unit,
  ) : Thread("VoiceIdEnrollment") {
    @Volatile private var stopped = false

    fun cancel() {
      stopped = true
    }

    @SuppressLint("MissingPermission") // Checked just below.
    override fun run() {
      if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        onDone(false, "Nova needs the microphone to learn your voice.")
        return
      }
      var profiler: EagleProfiler? = null
      var recorder: AudioRecord? = null
      try {
        profiler = EagleProfiler.Builder().setAccessKey(accessKey).build(context)
        val frame = ShortArray(profiler.frameLength)
        val minBuffer = AudioRecord.getMinBufferSize(profiler.sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        recorder = AudioRecord(
          MediaRecorder.AudioSource.VOICE_RECOGNITION,
          profiler.sampleRate,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT,
          maxOf(minBuffer, frame.size * 2 * 4),
        )
        if (recorder.state != AudioRecord.STATE_INITIALIZED) {
          onDone(false, "Couldn't use the microphone. Another app may be using it.")
          return
        }
        recorder.startRecording()
        val startedAt = System.currentTimeMillis()
        var percent = 0.0
        while (!stopped && percent < 100.0) {
          if (System.currentTimeMillis() - startedAt > ENROLL_TIMEOUT_MS) {
            onDone(false, "Nova couldn't hear enough of your voice. Try again somewhere quiet, speaking normally.")
            return
          }
          var read = 0
          while (read < frame.size && !stopped) {
            val n = recorder.read(frame, read, frame.size - read)
            if (n < 0) throw IllegalStateException("The microphone stopped (error $n).")
            read += n
          }
          if (stopped) break
          val now = profiler.enroll(frame).toDouble()
          if (now != percent) {
            percent = now
            onProgress(minOf(percent, 100.0))
          }
        }
        if (stopped) {
          onDone(false, null)
          return
        }
        val bytes = profiler.export().let { profile ->
          try {
            profile.bytes
          } finally {
            profile.delete()
          }
        }
        // Written whole, then moved into place, so a half-written profile is never used.
        val target = profileFile(context)
        val temp = File(target.parentFile, "${target.name}.tmp")
        temp.writeBytes(bytes)
        if (!temp.renameTo(target)) {
          target.delete()
          temp.renameTo(target)
        }
        onDone(true, null)
      } catch (e: Throwable) {
        onDone(false, describe(e))
      } finally {
        runCatching { recorder?.stop() }
        recorder?.release()
        profiler?.delete()
      }
    }
  }
}
