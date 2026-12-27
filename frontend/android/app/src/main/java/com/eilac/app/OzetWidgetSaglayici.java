package com.eilac.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import org.json.JSONObject;

public class OzetWidgetSaglayici extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        String ham = HatirlatmaYoneticisi.widgetMetni(context);
        String baslik = "e-İlaç";
        String satir = "Sıradaki ilaç";
        String alt = "Uygulamayı aç";
        try {
            JSONObject j = new JSONObject(ham);
            baslik = j.optString("baslik", baslik);
            satir = j.optString("satir", satir);
            alt = j.optString("alt", alt);
        } catch (Exception ignored) { /* varsayılan yazı */ }

        Intent ac = new Intent(context, MainActivity.class);
        ac.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 0, ac, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        for (int id : appWidgetIds) {
            RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_ozet);
            v.setTextViewText(R.id.widget_baslik, baslik);
            v.setTextViewText(R.id.widget_satir, satir);
            v.setTextViewText(R.id.widget_alt, alt);
            v.setOnClickPendingIntent(R.id.widget_kok, pi);
            appWidgetManager.updateAppWidget(id, v);
        }
    }
}
