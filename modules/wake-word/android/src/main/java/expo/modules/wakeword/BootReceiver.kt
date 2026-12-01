package expo.modules.wakeword

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * After a restart, Android 14 and later don't let an app start listening
 * to the microphone by itself (spec §9.2), so if the wake word was on,
 * Nova posts a notification that turns it back on with one tap.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED || !WakeWord.isEnabled(context)) return
    WakeWord.ensureChannels(context)
    val label = WakeWord.label(context)
    val notification = NotificationCompat.Builder(context, WakeWord.CHANNEL_ALERTS)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("Turn \"$label\" back on")
      .setContentText("The phone restarted. Tap to let Nova listen for \"$label\" again.")
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setAutoCancel(true)
      .setContentIntent(WakeWord.openAppIntent(context, woken = false))
      .build()
    try {
      NotificationManagerCompat.from(context).notify(WakeWord.NOTIFICATION_ALERT, notification)
    } catch (e: SecurityException) {
      // Notifications are off for Nova.
    }
  }
}
