package expo.modules.wakeword

import ai.picovoice.porcupine.Porcupine
import ai.picovoice.porcupine.PorcupineActivationException
import ai.picovoice.porcupine.PorcupineActivationLimitException
import ai.picovoice.porcupine.PorcupineActivationRefusedException
import ai.picovoice.porcupine.PorcupineActivationThrottledException
import ai.picovoice.porcupine.PorcupineException
import ai.picovoice.porcupine.PorcupineManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat

/**
 * Listens for the wake word with Porcupine, on the phone, in a foreground
 * service of type microphone (spec §9.2). Nothing leaves the phone until
 * the word is heard. On a wake it chimes, pauses itself (so speech
 * recognition can have the microphone) and hands over to JavaScript, which
 * resumes it when the conversation ends.
 */
class WakeWordService : Service() {
  companion object {
    const val ACTION_START = "expo.modules.wakeword.START"
    const val ACTION_STOP = "expo.modules.wakeword.STOP"
    const val ACTION_PAUSE = "expo.modules.wakeword.PAUSE"
    const val ACTION_RESUME = "expo.modules.wakeword.RESUME"
    const val EXTRA_ACCESS_KEY = "accessKey"
    const val EXTRA_KEYWORD = "keyword"
    const val EXTRA_KEYWORD_PATH = "keywordPath"
    const val EXTRA_SENSITIVITY = "sensitivity"
    const val EXTRA_LABEL = "label"

    /** If JavaScript never says it's done, listening comes back on by itself after this. */
    private const val SAFETY_RESUME_MS = 3 * 60 * 1000L
    /** After a wake JavaScript couldn't take, listening comes back after this. */
    private const val UNHANDLED_RESUME_MS = 60 * 1000L

    fun describe(error: Throwable): String = when (error) {
      is PorcupineActivationLimitException ->
        "This Picovoice AccessKey has reached its device limit. Free accounts allow a limited number of devices; check the Picovoice Console."
      is PorcupineActivationRefusedException ->
        "Picovoice refused this AccessKey. Check it in Settings → Wake word, or create a new one in the Picovoice Console."
      is PorcupineActivationThrottledException ->
        "Picovoice is limiting AccessKey checks right now. Try again in a while."
      is PorcupineActivationException ->
        "The Picovoice AccessKey couldn't be checked. Make sure it's right and the phone is online, then try again."
      else -> "The wake word stopped: ${error.message ?: error.javaClass.simpleName}"
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private var manager: PorcupineManager? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var label = "Jarvis"
  private val safetyResume = Runnable { resumeListening() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> stopEverything(turnedOff = true)
      ACTION_PAUSE -> pauseListening()
      ACTION_RESUME -> resumeListening()
      else -> start(intent)
    }
    // A microphone service can't be restarted from the background, so Android shouldn't try.
    return START_NOT_STICKY
  }

  private fun start(intent: Intent?) {
    val accessKey = intent?.getStringExtra(EXTRA_ACCESS_KEY)
    if (accessKey.isNullOrBlank()) {
      fail("Add your Picovoice AccessKey in Settings → Wake word first.")
      stopEverything(turnedOff = false)
      return
    }
    label = intent.getStringExtra(EXTRA_LABEL) ?: "Jarvis"
    WakeWord.ensureChannels(this)
    try {
      ServiceCompat.startForeground(
        this,
        WakeWord.NOTIFICATION_LISTENING,
        listeningNotification(),
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
      )
    } catch (e: Exception) {
      fail("Android didn't let Nova listen in the background. Open Nova and turn the wake word on again.")
      stopEverything(turnedOff = false)
      return
    }

    releaseEngine()
    try {
      val builder = PorcupineManager.Builder()
        .setAccessKey(accessKey)
        .setSensitivity(intent.getFloatExtra(EXTRA_SENSITIVITY, 0.5f))
        .setErrorCallback { error -> main.post { fail(describe(error)) } }
      val keywordPath = intent.getStringExtra(EXTRA_KEYWORD_PATH)
      if (keywordPath != null) {
        builder.setKeywordPath(keywordPath)
      } else {
        builder.setKeyword(Porcupine.BuiltInKeyword.valueOf(intent.getStringExtra(EXTRA_KEYWORD) ?: "JARVIS"))
      }
      // Detection arrives on the audio thread; the work happens on the main thread.
      manager = builder.build(applicationContext) { _ -> main.post { heard() } }
      manager?.start()
      WakeWord.running = true
      WakeWord.paused = false
      WakeWord.setEnabled(this, true, label)
      WakeWord.onStateChange?.invoke()
    } catch (e: PorcupineException) {
      fail(describe(e))
      stopEverything(turnedOff = false)
    } catch (e: IllegalArgumentException) {
      fail("Unknown wake word.")
      stopEverything(turnedOff = false)
    }
  }

  private fun heard() {
    if (!WakeWord.running || WakeWord.paused) return
    pauseListening()
    chime()
    // Keep the CPU awake while Nova listens and answers with the screen off.
    wakeLock = (getSystemService(Context.POWER_SERVICE) as PowerManager)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Nova:WakeWord")
      .apply { acquire(SAFETY_RESUME_MS) }

    val handled = WakeWord.onWake?.invoke() ?: false
    // If JavaScript isn't running, Nova starts talking once it opens.
    if (!handled) WakeWord.pendingWakeAt = System.currentTimeMillis()
    // Either way Nova comes to the front (over the lock screen where allowed): speech
    // recognition only gets the microphone reliably while Nova is the app on screen.
    showOpenNotification(handled)
    main.postDelayed(safetyResume, if (handled) SAFETY_RESUME_MS else UNHANDLED_RESUME_MS)
  }

  private fun pauseListening() {
    try {
      manager?.stop()
    } catch (e: PorcupineException) {
      // Already stopped.
    }
    WakeWord.paused = true
    WakeWord.onStateChange?.invoke()
  }

  private fun resumeListening() {
    main.removeCallbacks(safetyResume)
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    if (!WakeWord.running) return
    try {
      manager?.start()
      WakeWord.paused = false
      WakeWord.onStateChange?.invoke()
    } catch (e: PorcupineException) {
      fail(describe(e))
    }
  }

  private fun chime() {
    try {
      val tone = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 80)
      tone.startTone(ToneGenerator.TONE_PROP_ACK, 200)
      main.postDelayed({ tone.release() }, 400)
    } catch (e: RuntimeException) {
      // No chime on this phone; carry on without it.
    }
  }

  private fun listeningNotification() =
    NotificationCompat.Builder(this, WakeWord.CHANNEL_LISTENING)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("Nova is listening for \"$label\"")
      .setContentText("Say \"$label\" to talk to Nova. Nothing is sent until you do.")
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(WakeWord.openAppIntent(this, woken = false))
      .addAction(
        0,
        "Turn off",
        PendingIntent.getService(
          this,
          2,
          Intent(this, WakeWordService::class.java).setAction(ACTION_STOP),
          PendingIntent.FLAG_IMMUTABLE
        )
      )
      .build()

  private fun showOpenNotification(talking: Boolean) {
    val open = WakeWord.openAppIntent(this, woken = true) ?: return
    val builder = NotificationCompat.Builder(this, WakeWord.CHANNEL_ALERTS)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(if (talking) "Nova is listening" else "Nova heard you")
      .setContentText(if (talking) "Speak now. Tap to see the conversation." else "Tap to talk to Nova.")
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setAutoCancel(true)
      .setTimeoutAfter(WakeWord.PENDING_WAKE_MS)
      .setContentIntent(open)
    val notifications = getSystemService(NotificationManager::class.java)
    // Over the lock screen straight away where Android allows it.
    if (Build.VERSION.SDK_INT < 34 || notifications?.canUseFullScreenIntent() == true) {
      builder.setFullScreenIntent(open, true)
    }
    try {
      NotificationManagerCompat.from(this).notify(WakeWord.NOTIFICATION_ALERT, builder.build())
    } catch (e: SecurityException) {
      // Notifications are off for Nova; nothing more to do.
    }
  }

  private fun fail(message: String) {
    WakeWord.onError?.invoke(message)
  }

  private fun releaseEngine() {
    manager?.let {
      try {
        it.stop()
      } catch (e: PorcupineException) {
        // Already stopped.
      }
      it.delete()
    }
    manager = null
  }

  private fun stopEverything(turnedOff: Boolean) {
    main.removeCallbacks(safetyResume)
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    releaseEngine()
    WakeWord.running = false
    WakeWord.paused = false
    if (turnedOff) WakeWord.setEnabled(this, false)
    WakeWord.onStateChange?.invoke()
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    main.removeCallbacks(safetyResume)
    wakeLock?.let { if (it.isHeld) it.release() }
    releaseEngine()
    WakeWord.running = false
    WakeWord.paused = false
    WakeWord.onStateChange?.invoke()
    super.onDestroy()
  }
}
