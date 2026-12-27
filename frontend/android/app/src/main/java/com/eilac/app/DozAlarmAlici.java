package com.eilac.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class DozAlarmAlici extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String ilac = intent.getStringExtra("ilacAd");
        String kisi = intent.getStringExtra("kisi");
        String saat = intent.getStringExtra("saat");
        String dozId = intent.getStringExtra("dozId");
        String mesaj = (kisi != null && !kisi.isEmpty())
            ? kisi + " için ilaç içme saati geldi: " + ilac + " (" + saat + ")"
            : "İlacını içme saati geldi: " + ilac + " (" + saat + ")";
        HatirlatmaYoneticisi.bildirimGoster(context, "İlaç zamanı", mesaj, "doz-" + (dozId == null ? "0" : dozId));
        HatirlatmaYoneticisi.widgetleriGuncelle(context);
    }
}
