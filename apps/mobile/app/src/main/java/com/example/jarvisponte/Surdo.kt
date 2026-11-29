package com.example.jarvisponte

import android.content.Context
import android.os.Handler
import android.os.Looper
import java.text.Normalizer

/**
 * MODO DESCANSO / PROTOCOLO SURDO: o celular para de atender ("Jarvis" e "Mega Brain" são ignorados),
 * para você conversar perto dele sem ele achar que é com ele.
 * Liga: botão "Modo descanso" no Display ou dizendo "protocolo surdo" ao Jarvis.
 * Desliga: o mesmo botão (sem senha) ou falando "desativar protocolo surdo" e, em seguida, a senha ("abracadabra").
 *   Também vale tudo junto: "abracadabra, desativar protocolo surdo".
 * Fica guardado: se o celular reiniciar, continua em descanso.
 */
object Surdo {
    @Volatile var ativo = false; private set
    private val ouvintes = mutableSetOf<(Boolean) -> Unit>()
    private val main by lazy { Handler(Looper.getMainLooper()) }

    fun carregar(ctx: Context) { ativo = Config(ctx).surdo }
    fun definir(ctx: Context, sim: Boolean) {
        ativo = sim; Config(ctx).surdo = sim
        Registro.add("escuta", if (sim) "modo descanso ligado" else "modo descanso desligado")
        main.post { ouvintes.toList().forEach { it(sim) } }
    }
    fun ouvir(f: (Boolean) -> Unit) { ouvintes += f }
    fun parar(f: (Boolean) -> Unit) { ouvintes -= f }

    private fun norm(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}"), "")
        .lowercase().replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()

    /** "desativar protocolo surdo" (sem a senha): o celular passa a esperar a senha por alguns segundos. */
    fun ehPedidoDeSaida(texto: String): Boolean {
        val t = norm(texto)
        return t.contains("surd") && Regex("\\b(desativ\\w*|deslig\\w*|encerr\\w*|cancel\\w*|sair|sai|tira|acaba\\w*)\\b").containsMatchIn(t)
    }

    /** "abracadabra, desativar protocolo surdo": pedido de sair + "surdo" + a senha (tolera 2 letras erradas). */
    fun ehFraseDeSaida(texto: String, senha: String): Boolean = ehPedidoDeSaida(texto) && temSenha(texto, senha)

    /** A senha foi dita? (sozinha, depois do pedido de sair; tolera 2 letras erradas e palavra separada) */
    fun temSenha(texto: String, senha: String): Boolean {
        val t = norm(texto)
        val s = norm(senha).replace(" ", "")
        if (s.isEmpty() || t.replace(" ", "").contains(s)) return s.isNotEmpty()
        val p = t.split(" ")
        for (i in p.indices) for (k in 1..3) {
            if (i + k > p.size) continue
            if (distancia(p.subList(i, i + k).joinToString(""), s) <= 2) return true
        }
        return false
    }

    private fun distancia(a: String, b: String): Int {
        val d = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            var antes = d[0]; d[0] = i
            for (j in 1..b.length) {
                val tmp = d[j]
                d[j] = minOf(d[j] + 1, d[j - 1] + 1, antes + if (a[i - 1] == b[j - 1]) 0 else 1)
                antes = tmp
            }
        }
        return d[b.length]
    }
}
