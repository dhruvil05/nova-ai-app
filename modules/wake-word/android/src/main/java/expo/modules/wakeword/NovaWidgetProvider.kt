package expo.modules.wakeword

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/**
 * The home-screen widget: two buttons that open Nova at a link Expo Router
 * handles. The scheme is app.json's "scheme". (expo-widgets can't open the
 * app from an Android widget button, so this is a plain AppWidgetProvider.)
 */
class NovaWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = RemoteViews(context.packageName, R.layout.nova_widget).apply {
      setOnClickPendingIntent(R.id.nova_widget_talk, open(context, "newnova://talk", 1))
      setOnClickPendingIntent(R.id.nova_widget_note, open(context, "newnova://note/new", 2))
    }
    manager.updateAppWidget(ids, views)
  }

  private fun open(context: Context, link: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }
}
