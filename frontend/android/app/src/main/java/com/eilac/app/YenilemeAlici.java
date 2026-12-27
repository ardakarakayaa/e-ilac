package com.eilac.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class YenilemeAlici extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final PendingResult sonuc = goAsync();
        new Thread(() -> {
            try { HatirlatmaYoneticisi.sunucudanYenile(context); }
            catch (Exception ignored) { HatirlatmaYoneticisi.alarmlariKur(context); }
            finally {
                HatirlatmaYoneticisi.yenilemeyiKur(context);
                sonuc.finish();
            }
        }).start();
    }
}
