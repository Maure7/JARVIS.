package com.example.jarvisponte

import android.content.Context

/** Uma conexão só com a fita: a da ponte, se estiver rodando; senão uma própria do app. */
object LedCompartilhada {
    private var propria: Led? = null
    @Volatile var ultimoStatus = ""
    var aoMudar: ((String) -> Unit)? = null

    @Synchronized
    fun obter(ctx: Context): Led = PonteService.ledAtual ?: propria
        ?: Led(ctx.applicationContext, Config(ctx).ledMac) { s -> ultimoStatus = s; aoMudar?.invoke(s) }.also { propria = it }

    /** A ponte vai assumir a fita (ou o MAC mudou). */
    @Synchronized
    fun liberar() { propria?.fechar(); propria = null }
}
