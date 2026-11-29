package com.example.jarvisponte

import android.app.Activity
import android.app.AlertDialog
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.Intent
import android.view.View

/**
 * Hospeda o widget de clima de outro app (ex.: o da Samsung) na tela do Display.
 * Atenção: os dados desse widget são do app dele (Samsung/AccuWeather), não passam pelo Jarvis.
 */
class WidgetClima(private val act: Activity, private val cfg: Config, private val aoMudar: () -> Unit) {
    companion object {
        const val ID_HOST = 4711
        const val REQ_BIND = 41
        const val REQ_CONFIG = 42
        private val CLIMA = Regex("clima|tempo|weather|meteo", RegexOption.IGNORE_CASE)
    }
    private val mgr = AppWidgetManager.getInstance(act)
    val host = AppWidgetHost(act.applicationContext, ID_HOST)
    private var pendente = -1

    fun iniciar() { runCatching { host.startListening() } }
    fun parar() { runCatching { host.stopListening() } }

    fun escolher() {
        val pm = act.packageManager
        val todos = mgr.installedProviders
        fun nome(i: AppWidgetProviderInfo): String {
            val app = runCatching { pm.getApplicationLabel(pm.getApplicationInfo(i.provider.packageName, 0)).toString() }.getOrDefault(i.provider.packageName)
            return "${i.loadLabel(pm)} ($app)"
        }
        // os de clima primeiro
        val lista = todos.sortedBy { if (CLIMA.containsMatchIn(nome(it)) || CLIMA.containsMatchIn(it.provider.packageName)) 0 else 1 }
        if (lista.isEmpty()) { AlertDialog.Builder(act).setMessage("Nenhum widget instalado.").show(); return }
        AlertDialog.Builder(act).setTitle("Widget de clima")
            .setItems(lista.map { nome(it) }.toTypedArray()) { _, i -> vincular(lista[i]) }
            .setNegativeButton("Cancelar", null).show()
    }

    private fun vincular(info: AppWidgetProviderInfo) {
        val id = host.allocateAppWidgetId(); pendente = id
        if (mgr.bindAppWidgetIdIfAllowed(id, info.provider)) configurar(id, info)
        else {
            @Suppress("DEPRECATION")
            act.startActivityForResult(Intent(AppWidgetManager.ACTION_APPWIDGET_BIND)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER, info.provider), REQ_BIND)
        }
    }

    private fun configurar(id: Int, info: AppWidgetProviderInfo?) {
        if (info?.configure != null) runCatching { host.startAppWidgetConfigureActivityForResult(act, id, 0, REQ_CONFIG, null) }
            .onFailure { concluir(id) }
        else concluir(id)
    }

    /** Chamar de onActivityResult. Devolve true se era nosso. */
    fun aoResultado(req: Int, ok: Boolean): Boolean {
        if (req != REQ_BIND && req != REQ_CONFIG) return false
        val id = pendente
        if (id < 0) return true
        if (!ok) { host.deleteAppWidgetId(id); pendente = -1; return true }
        if (req == REQ_BIND) configurar(id, mgr.getAppWidgetInfo(id)) else concluir(id)
        return true
    }

    private fun concluir(id: Int) {
        val antigo = cfg.widgetClima
        if (antigo >= 0 && antigo != id) host.deleteAppWidgetId(antigo)
        cfg.widgetClima = id; pendente = -1
        aoMudar()
    }

    fun criarVista(): View? {
        val id = cfg.widgetClima
        if (id < 0) return null
        val info = mgr.getAppWidgetInfo(id) ?: run { cfg.widgetClima = -1; return null }
        return host.createView(act.applicationContext, id, info)
    }
}
