package com.example.jarvisponte

import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * MODO RESERVA: pede ao Termux para manter rodando a cópia do cérebro (scripts/reserva/rodar.sh).
 * O rodar.sh só deixa uma cópia por vez, então chamar de novo é seguro.
 * Precisa: Termux instalado, "allow-external-apps = true" no Termux e a permissão RUN_COMMAND
 * (as três o instalador do PC deixa prontas: scripts/reserva/instalar-celular.mjs).
 */
object Reserva {
    private const val HOME = "/data/data/com.termux/files/home"
    @Volatile private var ultimaVez = 0L

    fun garantir(ctx: Context, forcar: Boolean = false) {
        val agora = System.currentTimeMillis()
        if (!forcar && agora - ultimaVez < 120_000) return // no máximo a cada 2 min
        ultimaVez = agora
        try {
            val i = Intent("com.termux.RUN_COMMAND")
                .setClassName("com.termux", "com.termux.app.RunCommandService")
                .putExtra("com.termux.RUN_COMMAND_PATH", "$HOME/jarvis/scripts/reserva/rodar.sh")
                .putExtra("com.termux.RUN_COMMAND_WORKDIR", "$HOME/jarvis")
                .putExtra("com.termux.RUN_COMMAND_BACKGROUND", true)
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
            Registro.add("reserva", "pedi ao Termux para ligar o cérebro reserva")
        } catch (e: Exception) {
            Registro.add("reserva", "Termux indisponível: ${e.message}")
        }
    }
}
