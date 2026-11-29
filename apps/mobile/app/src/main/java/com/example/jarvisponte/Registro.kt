package com.example.jarvisponte

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Registro de depuração em memória (últimas 40 linhas). Nunca é gravado nem enviado. */
object Registro {
    private val linhas = ArrayDeque<String>()
    private val fmt = SimpleDateFormat("HH:mm:ss", Locale.ROOT)
    var aoMudar: (() -> Unit)? = null

    @Synchronized fun add(origem: String, s: String) {
        if (s.startsWith("Gravando… nível") || s.startsWith("Ouvindo… (entendi")) return // barulho demais
        linhas.addLast("${fmt.format(Date())} $origem: $s")
        while (linhas.size > 40) linhas.removeFirst()
        aoMudar?.invoke()
    }
    @Synchronized fun texto() = linhas.reversed().joinToString("\n")
}
