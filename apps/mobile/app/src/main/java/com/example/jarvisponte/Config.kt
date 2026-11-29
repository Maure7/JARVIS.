package com.example.jarvisponte

import android.content.Context

/** Configurações guardadas só no celular (o token nunca sai daqui, exceto para o PC). */
class Config(ctx: Context) {
    private val p = ctx.getSharedPreferences("jarvis", Context.MODE_PRIVATE)
    private fun s(k: String, padrao: String) = p.getString(k, padrao) ?: padrao
    private fun put(k: String, v: String) = p.edit().putString(k, v).apply()

    var token: String get() = s("token", ""); set(v) = put("token", v.trim())
    var host: String get() = s("host", "192.168.0.10"); set(v) = put("host", v.trim())
    var ledMac: String get() = s("ledMac", "AA:BB:CC:DD:EE:FF"); set(v) = put("ledMac", v.trim().uppercase())
    /** MAC da placa de rede (cabo) do PC, para o Wake-on-LAN. O cérebro informa sozinho no /status. */
    var pcMac: String get() = s("pcMac", ""); set(v) = put("pcMac", v.trim().uppercase().replace('-', ':'))
    var ativo: Boolean get() = p.getBoolean("ativo", false); set(v) = p.edit().putBoolean("ativo", v).apply()
    var escutaAtiva: Boolean get() = p.getBoolean("escutaAtiva", false); set(v) = p.edit().putBoolean("escutaAtiva", v).apply()
    /** Pedido transcrito pelo reconhecimento OFFLINE do Android (mais rápido). false = áudio vai ao Whisper do PC. */
    var reconhecimentoAndroid: Boolean get() = p.getBoolean("reconhecimentoAndroid", true); set(v) = p.edit().putBoolean("reconhecimentoAndroid", v).apply()

    /** Modo descanso / protocolo surdo ligado (o celular não atende ninguém). */
    var surdo: Boolean get() = p.getBoolean("surdo", false); set(v) = p.edit().putBoolean("surdo", v).apply()
    /** Senha falada para sair do protocolo surdo. */
    var senhaSurdo: String get() = s("senhaSurdo", "abracadabra"); set(v) = put("senhaSurdo", v.trim())
    /** Sensibilidade da palavra de ativação, de 1 a 8 (ganho = valor / 2). 6 = 3x: ouve "Jarvis" a 2-3 m. */
    var ganhoEscuta: Int get() = p.getInt("ganhoEscuta", 6); set(v) = p.edit().putInt("ganhoEscuta", v.coerceIn(1, 8)).apply()
    /** Microfone com ganho automático (ouve de longe). false = o antigo, cru (só de perto). */
    var fonteMicLonge: Boolean get() = p.getBoolean("fonteMicLonge", true); set(v) = p.edit().putBoolean("fonteMicLonge", v).apply()
    /** Voz e inteligência do Gemini Live. false = caminho antigo (reconhecimento do Android + PC + TTS). */
    var usarGemini: Boolean get() = p.getBoolean("usarGemini", true); set(v) = p.edit().putBoolean("usarGemini", v).apply()

    // Clima: cidade FIXA (nada de GPS)
    var cidade: String get() = s("cidade", "Sant'Ana do Livramento"); set(v) = put("cidade", v.trim())
    var lat: String get() = s("lat", "-30.8908"); set(v) = put("lat", v.trim())
    var lon: String get() = s("lon", "-55.5328"); set(v) = put("lon", v.trim())
    /** Widget de clima de outro app (ex.: Samsung) no lugar do clima próprio. -1 = clima próprio. */
    var widgetClima: Int get() = p.getInt("widgetClima", -1); set(v) = p.edit().putInt("widgetClima", v).apply()

    // Tela: modo noturno e brilho
    var noiteInicio: Int get() = p.getInt("noiteInicio", 23); set(v) = p.edit().putInt("noiteInicio", v.coerceIn(0, 23)).apply()
    var noiteFim: Int get() = p.getInt("noiteFim", 7); set(v) = p.edit().putInt("noiteFim", v.coerceIn(0, 23)).apply()
    var brilhoDia: Int get() = p.getInt("brilhoDia", 60); set(v) = p.edit().putInt("brilhoDia", v.coerceIn(5, 100)).apply()
    var brilhoNoite: Int get() = p.getInt("brilhoNoite", 15); set(v) = p.edit().putInt("brilhoNoite", v.coerceIn(1, 100)).apply()

    val porta = 7777
    val portaDescoberta = 7778
    fun configurado() = token.length >= 32
}
