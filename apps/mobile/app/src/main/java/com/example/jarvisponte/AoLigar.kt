package com.example.jarvisponte

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Quando o celular reinicia (ou o app é atualizado pelo Android Studio), a ponte volta sozinha (se estava ligada). */
class AoLigar : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val acao = intent.action
        if ((acao == Intent.ACTION_BOOT_COMPLETED || acao == Intent.ACTION_MY_PACKAGE_REPLACED) && Config(ctx).ativo) PonteService.iniciar(ctx)
    }
}
