package com.example.jarvisponte

import java.util.concurrent.Executors

/**
 * Trabalho fora da tela, numa fila única (em vez de criar uma Thread nova a cada toque ou a cada 15 s).
 * Menos memória e nada de duas ordens da LED brigando: elas saem na ordem em que foram tocadas.
 */
object Fundo {
    private val fila = Executors.newSingleThreadExecutor { r -> Thread(r, "JarvisFundo").apply { isDaemon = true } }
    private val rede = Executors.newFixedThreadPool(2) { r -> Thread(r, "JarvisRede").apply { isDaemon = true } }
    /** Ordens da LED e outras coisas que precisam de ordem. */
    fun led(acao: () -> Unit) { fila.execute { runCatching(acao).onFailure { Registro.add("erro", "LED: ${it.message}") } } }
    /** Pedidos de rede (status do PC, clima): até dois ao mesmo tempo. */
    fun rede(acao: () -> Unit) { rede.execute { runCatching(acao).onFailure { Registro.add("erro", "rede: ${it.message}") } } }
}
