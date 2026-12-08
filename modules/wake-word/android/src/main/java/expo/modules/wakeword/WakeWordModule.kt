package expo.modules.wakeword

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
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

  /** Locked: the lock screen is up, or would be if Nova weren't showing over it. */
  private fun isLocked(): Boolean =
    (context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isDeviceLocked

  /** Tells JavaScript when the phone locks or unlocks, so Nova can hide or show the user's things. */
  private var lockReceiver: BroadcastReceiver? = null

  /** The voice ID recording in progress, if any. */
  private var enrollment: VoiceId.Enrollment? = null

  private fun command(action: String) {
    if (!WakeWord.running) return
    context.startService(Intent(context, WakeWordService::class.java).setAction(action))
  }

  override fun definition() = ModuleDefinition {
    Name("NovaWakeWord")

    Events("onWake", "onError", "onStateChange", "onLockChange", "onEnrollProgress", "onEnrollDone")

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
      val receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          sendEvent("onLockChange", mapOf("locked" to isLocked()))
        }
      }
      val filter = IntentFilter().apply {
        addAction(Intent.ACTION_USER_PRESENT)
        addAction(Intent.ACTION_SCREEN_OFF)
        addAction(Intent.ACTION_SCREEN_ON)
      }
      // System broadcasts still arrive with NOT_EXPORTED, and other apps can't fake them.
      ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
      lockReceiver = receiver
    }
    OnDestroy {
      WakeWord.onWake = null
      WakeWord.onError = null
      WakeWord.onStateChange = null
      lockReceiver?.let { runCatching { context.unregisterReceiver(it) } }
      lockReceiver = null
      enrollment?.cancel()
      enrollment = null
    }

    Function("getState") { state() }

    /** Voice ID: whether the owner's voice has been learned. */
    Function("hasVoiceProfile") { VoiceId.hasProfile(context) }

    Function("deleteVoiceProfile") {
      enrollment?.cancel()
      VoiceId.deleteProfile(context)
    }

    /**
     * Records the owner speaking until Eagle has learned their voice,
     * sending onEnrollProgress and then onEnrollDone. The wake word must be
     * paused first, so the microphone is free.
     */
    Function("startVoiceEnrollment") { accessKey: String ->
      enrollment?.cancel()
      lateinit var job: VoiceId.Enrollment
      job = VoiceId.Enrollment(
        context,
        accessKey,
        onProgress = { percent -> sendEvent("onEnrollProgress", mapOf("percent" to percent)) },
        onDone = { saved, error ->
          if (enrollment === job) enrollment = null
          sendEvent("onEnrollDone", mapOf("saved" to saved, "error" to error))
        },
      )
      enrollment = job
      job.start()
    }

    Function("stopVoiceEnrollment") { enrollment?.cancel() }

    /**
     * How much a recorded request (a 16 kHz WAV file) sounds like the owner,
     * from 0 to 1, or null if there wasn't enough speech. Runs off the main thread.
     */
    AsyncFunction("verifySpeaker") { accessKey: String, wavPath: String ->
      try {
        VoiceId.verify(context, accessKey, wavPath)
      } catch (e: IllegalArgumentException) {
        throw CodedException(e.message ?: "The recording couldn't be read.")
      } catch (e: Exception) {
        throw CodedException(VoiceId.describe(e))
      }
    }

    /** True while the phone is locked, even when Nova is showing over the lock screen. */
    Function("isDeviceLocked") { isLocked() }

    /**
     * Shows Android's own unlock prompt (fingerprint, face or PIN) over the
     * lock screen. Resolves true once the phone is unlocked, false if the
     * user cancels or it fails. Nova never sees the fingerprint or PIN.
     */
    AsyncFunction("requestUnlock") { promise: Promise ->
      val keyguard = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
      if (!keyguard.isDeviceLocked) {
        promise.resolve(true)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        promise.resolve(false)
        return@AsyncFunction
      }
      activity.runOnUiThread {
        keyguard.requestDismissKeyguard(activity, object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() {
            promise.resolve(true)
          }
          override fun onDismissCancelled() {
            promise.resolve(false)
          }
          override fun onDismissError() {
            promise.resolve(false)
          }
        })
      }
    }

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
