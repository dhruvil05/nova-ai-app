package expo.modules.wakeword

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class StartOptions : Record {
  @Field val accessKey: String = ""
  /** A built-in Porcupine keyword, such as JARVIS. Ignored when keywordPath is set. */
  @Field val keyword: String = "JARVIS"
  /** A .ppn file trained in the Picovoice Console, such as "Hey Nova". */
  @Field val keywordPath: String? = null
  @Field val sensitivity: Double = 0.5
  /** The words to show in notifications, such as "Jarvis". */
  @Field val label: String = "Jarvis"
}

/** What JavaScript sees of the wake-word service. */
class WakeWordModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun state() = mapOf(
    "running" to WakeWord.running,
    "paused" to WakeWord.paused,
    "enabled" to WakeWord.isEnabled(context)
  )

  private fun command(action: String) {
    if (!WakeWord.running) return
    context.startService(Intent(context, WakeWordService::class.java).setAction(action))
  }

  override fun definition() = ModuleDefinition {
    Name("NovaWakeWord")

    Events("onWake", "onError", "onStateChange")

    // While JavaScript listens and Nova has a window, wakes go to it; otherwise the service opens Nova instead.
    OnStartObserving("onWake") {
      WakeWord.onWake = wake@{
        val activity = appContext.currentActivity ?: return@wake false
        // Before the service's notification brings Nova up, so it shows over the lock screen.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
          activity.runOnUiThread {
            activity.setShowWhenLocked(true)
            activity.setTurnScreenOn(true)
          }
        }
        sendEvent("onWake", mapOf<String, Any?>())
        true
      }
    }
    OnStopObserving("onWake") { WakeWord.onWake = null }

    OnCreate {
      WakeWord.onError = { message -> sendEvent("onError", mapOf("message" to message)) }
      WakeWord.onStateChange = { sendEvent("onStateChange", state()) }
    }
    OnDestroy {
      WakeWord.onWake = null
      WakeWord.onError = null
      WakeWord.onStateChange = null
    }

    Function("getState") { state() }

    // Must be called while Nova is on screen: Android 14+ only lets a visible app start listening.
    Function("start") { options: StartOptions ->
      val intent = Intent(context, WakeWordService::class.java)
        .setAction(WakeWordService.ACTION_START)
        .putExtra(WakeWordService.EXTRA_ACCESS_KEY, options.accessKey)
        .putExtra(WakeWordService.EXTRA_KEYWORD, options.keyword)
        .putExtra(WakeWordService.EXTRA_SENSITIVITY, options.sensitivity.toFloat())
        .putExtra(WakeWordService.EXTRA_LABEL, options.label)
      options.keywordPath?.let { intent.putExtra(WakeWordService.EXTRA_KEYWORD_PATH, Uri.parse(it).path ?: it) }
      ContextCompat.startForegroundService(context, intent)
    }

    Function("stop") {
      WakeWord.setEnabled(context, false)
      context.stopService(Intent(context, WakeWordService::class.java))
    }

    /** Stops listening for the wake word while Nova uses the microphone itself. */
    Function("pause") { command(WakeWordService.ACTION_PAUSE) }

    /** Listens for the wake word again after a conversation. */
    Function("resume") { command(WakeWordService.ACTION_RESUME) }

    /** True once if Nova was just opened because it heard the wake word while JavaScript wasn't running. */
    Function("takePendingWake") {
      val heardAt = WakeWord.pendingWakeAt
      WakeWord.pendingWakeAt = 0L
      heardAt > 0 && System.currentTimeMillis() - heardAt < WakeWord.PENDING_WAKE_MS
    }

    /** Lets Nova show over the lock screen and turn the screen on, during a conversation started by the wake word. */
    Function("showOverLockScreen") { show: Boolean ->
      val activity = appContext.currentActivity ?: return@Function
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        activity.runOnUiThread {
          activity.setShowWhenLocked(show)
          activity.setTurnScreenOn(show)
        }
      }
    }

    /** Removes the "Nova is listening" notification once the conversation is over. */
    Function("clearWakeNotification") {
      NotificationManagerCompat.from(context).cancel(WakeWord.NOTIFICATION_ALERT)
    }

    Function("isIgnoringBatteryOptimizations") {
      (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(context.packageName)
    }

    /** Asks Android to stop putting Nova to sleep, so it keeps listening (spec §9.3). */
    Function("openBatterySettings") {
      val ask = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(ask)
      } catch (e: Exception) {
        context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    /** Nova's page in the phone's app settings, where autostart and battery options usually are. */
    Function("openAppSettings") {
      context.startActivity(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }
  }
}
