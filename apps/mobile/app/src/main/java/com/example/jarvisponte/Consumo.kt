package com.example.jarvisponte

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.app.Notification
import android.view.View
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar

/** Busca o consumo no cérebro (PC ou reserva) e avisa quando a janela de 5 h do Claude zera. */
object Consumo {
    private const val CANAL = "consumo"
    fun buscar(cfg: Config): JSONObject? = try {
        val c = URL("http://${Destino.host(cfg)}:${cfg.porta}/uso").openConnection() as HttpURLConnection
        c.connectTimeout = 2500; c.readTimeout = 4000
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        val r = if (c.responseCode == 200) JSONObject(c.inputStream.bufferedReader().use { it.readText() }) else null
        c.disconnect(); r
    } catch (_: Exception) { null }

    /** Chamado a cada minuto pelo PonteService. Avisa uma vez por janela; de noite ou em descanso, guarda para depois. */
    fun conferirAviso(ctx: Context, cfg: Config, uso: JSONObject?) {
        val p = ctx.getSharedPreferences("consumo", Context.MODE_PRIVATE)
        val j = uso?.optJSONObject("claude")?.optJSONObject("janela")
        if (j != null && j.optBoolean("ativa")) { p.edit().putLong("fimPendente", j.optLong("fim")).apply(); return }
        val fim = p.getLong("fimPendente", 0)
        if (fim == 0L || System.currentTimeMillis() < fim) return
        val h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val noite = if (cfg.noiteInicio > cfg.noiteFim) h >= cfg.noiteInicio || h < cfg.noiteFim else h in cfg.noiteInicio until cfg.noiteFim
        if (noite || Surdo.ativo) return // fica pendente até amanhecer / sair do descanso
        p.edit().putLong("fimPendente", 0).apply()
        notificar(ctx)
    }

    private fun notificar(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CANAL, "Consumo das IAs", NotificationManager.IMPORTANCE_DEFAULT))
        val abrir = PendingIntent.getActivity(ctx, 2, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        nm.notify(7, Notification.Builder(ctx, CANAL)
            .setContentTitle("Claude liberado de novo")
            .setContentText("A janela de 5 horas zerou: limite cheio para usar.")
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentIntent(abrir).setAutoCancel(true).build())
        Registro.add("consumo", "aviso: janela do Claude zerou")
    }
}

/** Página do carrossel com os dois anéis. */
class PaginaConsumo(v: View) {
    private val status: TextView = v.findViewById(R.id.consumoStatus)
    private val anelClaude: ConsumoAnel = v.findViewById(R.id.anelClaude)
    private val anelGemini: ConsumoAnel = v.findViewById(R.id.anelGemini)
    private val claudeTexto: TextView = v.findViewById(R.id.claudeTexto)
    private val geminiTexto: TextView = v.findViewById(R.id.geminiTexto)
    init { anelClaude.cor = 0xFFD97757.toInt(); anelGemini.cor = 0xFF4F8DF7.toInt() }

    fun mostrar(u: JSONObject?) {
        if (u == null) { status.text = "Sem resposta do JARVIS"; return }
        status.text = if (Destino.reserva) "Pelo celular (modo reserva)" else "Atualizado agora"
        val c = u.optJSONObject("claude"); val g = u.optJSONObject("gemini")
        val j = c?.optJSONObject("janela")
        anelClaude.definir(c?.optDouble("fracao", 0.0)?.toFloat() ?: 0f)
        claudeTexto.text = if (j?.optBoolean("ativa") == true) {
            val falta = ((j.optLong("fim") - System.currentTimeMillis()) / 60_000).coerceAtLeast(0)
            "${mil(j.optLong("tokens"))} tokens\nzera em ${falta / 60}h${"%02d".format(falta % 60)}"
        } else "Liberado\nnenhuma janela aberta"
        anelGemini.definir(g?.optDouble("fracao", 0.0)?.toFloat() ?: 0f)
        anelGemini.rotulo = "${g?.optInt("sessoes") ?: 0}"
        geminiTexto.text = "${g?.optInt("sessoes") ?: 0} de ${g?.optInt("limiteSessoes") ?: 50} conversas\n${g?.optInt("falas") ?: 0} falas"
    }
    private fun mil(n: Long) = if (n >= 1000) "%.1f mil".format(n / 1000.0) else n.toString()
}
