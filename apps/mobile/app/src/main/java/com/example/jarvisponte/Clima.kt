package com.example.jarvisponte

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Clima pelo próprio celular: Open-Meteo (grátis, sem conta, sem chave).
 * Recebe só as coordenadas FIXAS da cidade configurada (nada de GPS). Cache de 30 min.
 */
object Clima {
    data class Agora(val temp: Int, val min: Int, val max: Int, val codigo: Int, val dia: Boolean)

    private const val VALIDADE = 30 * 60_000L

    fun emCache(ctx: Context): Agora? {
        val p = ctx.getSharedPreferences("clima", Context.MODE_PRIVATE)
        return p.getString("json", null)?.let { runCatching { ler(JSONObject(it)) }.getOrNull() }
    }
    fun precisaAtualizar(ctx: Context) =
        System.currentTimeMillis() - ctx.getSharedPreferences("clima", Context.MODE_PRIVATE).getLong("quando", 0) > VALIDADE

    /** Chamar fora da thread principal. */
    fun buscar(ctx: Context, cfg: Config): Agora? = try {
        val url = "https://api.open-meteo.com/v1/forecast?latitude=${cfg.lat}&longitude=${cfg.lon}" +
            "&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1"
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 5000; c.readTimeout = 5000
        val txt = c.inputStream.bufferedReader().use { it.readText() }
        c.disconnect()
        val r = ler(JSONObject(txt))
        ctx.getSharedPreferences("clima", Context.MODE_PRIVATE).edit()
            .putString("json", txt).putLong("quando", System.currentTimeMillis()).apply()
        r
    } catch (_: Exception) { null }

    fun ler(j: JSONObject): Agora {
        val a = j.getJSONObject("current"); val d = j.getJSONObject("daily")
        return Agora(Math.round(a.getDouble("temperature_2m")).toInt(),
            Math.round(d.getJSONArray("temperature_2m_min").getDouble(0)).toInt(),
            Math.round(d.getJSONArray("temperature_2m_max").getDouble(0)).toInt(),
            a.getInt("weather_code"), a.optInt("is_day", 1) == 1)
    }

    /** Códigos WMO -> texto curto. */
    fun descricao(c: Int) = when (c) {
        0 -> "Céu limpo"; 1 -> "Quase limpo"; 2 -> "Parcialmente nublado"; 3 -> "Nublado"
        45, 48 -> "Neblina"
        51, 53, 55, 56, 57 -> "Garoa"
        61, 63, 66 -> "Chuva"; 65, 67 -> "Chuva forte"
        71, 73, 75, 77 -> "Neve"
        80, 81 -> "Pancadas de chuva"; 82 -> "Pancadas fortes"
        85, 86 -> "Neve"
        95 -> "Trovoadas"; 96, 99 -> "Trovoadas com granizo"
        else -> "—"
    }
    fun simbolo(c: Int, dia: Boolean) = when (c) {
        0, 1 -> if (dia) "☀" else "☾"
        2 -> "⛅"; 3 -> "☁"; 45, 48 -> "≋"
        in 51..67, in 80..82 -> "☂"
        in 71..77, 85, 86 -> "❄"
        in 95..99 -> "⚡"
        else -> "·"
    }
}
