package com.eilac.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class YenidenBaslatAlici extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String eylem = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(eylem) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(eylem)) {
            HatirlatmaYoneticisi.baslat(context);
            HatirlatmaYoneticisi.yenilemeyiKur(context);
        }
    }
}
