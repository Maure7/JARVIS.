package com.example.jarvisponte

import android.os.Handler
import android.os.Looper

/**
 * Estado da conversa, compartilhado entre o serviço de escuta (quem sabe o que está acontecendo)
 * e a tela (que só observa e desenha o anel). Sem bibliotecas: um "observador" simples.
 */
object EstadoJarvis {
    enum class Estado { PARADO, OCIOSO, OUVINDO, PENSANDO, FALANDO, ERRO }

    @Volatile var estado = Estado.PARADO; private set
    /** Volume da voz enquanto grava (0..1). O anel lê a cada quadro. */
    @Volatile var nivel = 0f
    /** "jarvis" ou "megabrain" (vem do /status do PC). */
    @Volatile var persona = "jarvis"
    @Volatile var protocoloZero = false
    /** App aberto numa página que não é o Display: o Jarvis não atende por voz. */
    @Volatile var escutaBloqueada = false

    private val main = Handler(Looper.getMainLooper())
    private val ouvintes = mutableSetOf<(Estado) -> Unit>()
    private val voltar = Runnable { definir(Estado.OCIOSO) }

    fun definir(e: Estado) {
        main.removeCallbacks(voltar)
        if (e != Estado.OUVINDO) nivel = 0f
        if (estado == e) return
        estado = e
        main.post { ouvintes.toList().forEach { it(e) } }
    }
    /** Pisca o erro e volta a esperar. */
    fun erro() { definir(Estado.ERRO); main.postDelayed(voltar, 900) }
    /** O PC fala a resposta: o celular não sabe quando termina, então estima pelo tamanho do texto. */
    fun falandoPor(ms: Long) { definir(Estado.FALANDO); main.postDelayed(voltar, ms) }

    fun ouvir(f: (Estado) -> Unit) { ouvintes += f }
    fun parar(f: (Estado) -> Unit) { ouvintes -= f }
}
