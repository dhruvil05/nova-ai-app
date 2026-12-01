package expo.modules.wakeword

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * State shared by the wake-word service, the module that JavaScript talks
 * to, and the boot receiver (spec §9.2).
 */
object WakeWord {
  const val CHANNEL_LISTENING = "nova_wake_word"
  const val CHANNEL_ALERTS = "nova_wake_alerts"
  const val NOTIFICATION_LISTENING = 4201
  const val NOTIFICATION_ALERT = 4202
  /** Extra on the launch intent when Nova was opened because it heard the wake word. */
  const val EXTRA_WOKEN = "nova_wake"
  /** How long a wake heard while JavaScript wasn't running still counts when Nova opens. */
  const val PENDING_WAKE_MS = 2 * 60 * 1000L

  private const val PREFS = "nova_wake_word"

  /** Set while JavaScript listens for wakes; returns true when it took the wake. */
  @Volatile var onWake: (() -> Boolean)? = null
  @Volatile var onError: ((String) -> Unit)? = null
  @Volatile var onStateChange: (() -> Unit)? = null

  @Volatile var running = false
  @Volatile var paused = false
  /** When a wake was heard that JavaScript couldn't take, so the app can start talking once it opens. */
  @Volatile var pendingWakeAt = 0L

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** Remembered across reboots, so Nova can offer to turn listening back on. */
  fun setEnabled(context: Context, enabled: Boolean, label: String? = null) {
    val editor = prefs(context).edit()
    editor.putBoolean("enabled", enabled)
    if (label != null) editor.putString("label", label)
    editor.apply()
  }

  fun isEnabled(context: Context) = prefs(context).getBoolean("enabled", false)

  fun label(context: Context) = prefs(context).getString("label", "Jarvis") ?: "Jarvis"

  fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_LISTENING, "Wake word", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shown while Nova listens for its wake word."
        setShowBadge(false)
      }
    )
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ALERTS, "Wake word alerts", NotificationManager.IMPORTANCE_HIGH).apply {
        description = "When Nova heard you but needs to be opened, or needs turning back on after a restart."
      }
    )
  }

  /** Opens Nova; `woken` marks that it was opened because the wake word was heard. */
  fun openAppIntent(context: Context, woken: Boolean): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    if (woken) launch.putExtra(EXTRA_WOKEN, true)
    return PendingIntent.getActivity(
      context,
      if (woken) 1 else 0,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }
}
