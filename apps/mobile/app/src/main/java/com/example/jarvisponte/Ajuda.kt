package com.example.jarvisponte

import android.content.Context
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import com.google.android.material.dialog.MaterialAlertDialogBuilder

/** FAQ de cada tela do app: o que ela faz e com que tecnologia. Aberto pelo "?" discreto no canto. */
object Ajuda {
    private val TEXTOS = mapOf(
        "display" to ("Display" to """
O QUE FAZ
• Mostra hora, data e o clima da cidade (sem GPS).
• O anel é o Jarvis: cinza esperando; aceso na cor do assistente quando ouve, pensa ou fala; vermelho se algo deu errado.
• Diga "Jarvis" ou "Mega Brain" com esta página na frente. A conversa é com o Gemini, que pode acender a luz, ler o Moodle, anotar no Obsidian, dar notícias e mais.
• Interruptor JARVIS ⇄ MEGA BRAIN: troca o assistente no PC e a voz do Gemini (Charon ou Puck) a partir da próxima conversa.
• Modo descanso: o Jarvis para de atender, para você conversar perto do celular. Liga pelo botão ou dizendo "protocolo surdo"; desliga pelo botão (sem senha) ou dizendo "desativar protocolo surdo" e, depois do bip, a senha "abracadabra".
• Toque longo no clima: troca por um widget de outro app.
• Proteção da tela: o conteúdo se move a cada 3 min e, parado à noite, vira um relógio quase apagado.
• Deslize para os lados: LED à esquerda, PC à direita. Sem toques por 30 s, volta para cá.

TECNOLOGIAS
Kotlin · ViewPager2 · Canvas (anel) · Vosk (palavra de ativação, offline) · Gemini Live (voz em tempo real) · Open-Meteo (clima)
""".trim()),
        "led" to ("Luz do quarto" to """
O QUE FAZ
• Liga, desliga, troca a cor e o brilho da fita LED.
• Efeitos: pulso na última cor tocada, gradientes (pôr do sol, oceano, aurora, fogo, colorado) e arco-íris. "Parar" deixa a cor fixa.
• Fala direto com a fita por Bluetooth: funciona mesmo com o PC desligado.
• Os efeitos são animados aqui no celular, cerca de 25 vezes por segundo, misturando as cores em OKLab (sem cinza no meio).
• Fita vermelha pulsando = o Claude está usando o computador ou pedindo uma permissão.
• Com o Protocolo Zero ativo, a luz fica bloqueada.

TECNOLOGIAS
Bluetooth LE (GATT) · fita BJ_LED / MohuanLED · Kotlin · OKLab
""".trim()),
        "consumo" to ("Consumo das IAs" to """
O QUE FAZ
• Anel do Claude: quanto da janela de 5 horas do Claude Pro já foi usado, e em quanto tempo ela zera.
  O limite do Pro não é por dia: a janela começa na primeira mensagem e dura 5 h.
• Anel do Gemini: conversas por voz de hoje (o número no meio) e falas.
• Quando a janela do Claude zera, chega uma notificação: "Claude liberado de novo".
  De madrugada ou no modo descanso, o aviso espera.
• É uma estimativa: conta o que o JARVIS e o Claude Code deste PC gastaram (o claude.ai no navegador não entra).
  O teto da janela fica em config: limites.tokensJanela.

TECNOLOGIAS
Canvas (anéis animados) · HTTP com token · notificação do Android
""".trim()),
        "pc" to ("Computador" to """
O QUE FAZ
• Ligar: manda o "pacote mágico" (Wake-on-LAN) pela rede de casa; o PC liga em alguns segundos.
• Desligar: segure o botão por 2 s. O PC desliga em 60 s, e dá para cancelar.
• Interruptores JARVIS e Voz: abrem e fecham o cérebro (com o painel) e a voz do PC sem você ir até lá.
  Quem faz isso é o "agente", um programa pequeno que abre junto com o Windows.
• O PC ligado pelo celular já sobe o JARVIS sozinho (o agente liga tudo ao iniciar).
• O status (ligado, desligando, assistente ativo) é atualizado a cada 15 s.

TECNOLOGIAS
Wake-on-LAN (UDP) · agente em Node.js no Windows (porta 7780) · HTTP com token · descoberta automática do PC na rede
""".trim()),
        "dev" to ("Modo desenvolvedor" to """
O QUE FAZ
• Liga e conecta tudo: token e endereço do PC, ponte com o cérebro, escuta por voz e a fita LED.
• Sensibilidade do "Jarvis": suba se ele não te ouvir de longe; desça se ativar sozinho. Depois, toque em Parar e Iniciar na escuta.
• "Voz e inteligência do Gemini": desligado, volta o caminho antigo (reconhecimento do Android + PC).
• O registro embaixo mostra o que aconteceu (conexões, erros, o que a escuta entendeu).

TECNOLOGIAS
Kotlin · serviços em primeiro plano (Android) · Vosk · Gemini Live · Bluetooth LE · Server-Sent Events
""".trim()),
    )

    fun mostrar(ctx: Context, tela: String) {
        val (titulo, texto) = TEXTOS[tela] ?: return
        MaterialAlertDialogBuilder(ctx).setTitle(titulo).setMessage(texto).setPositiveButton("Entendi", null).show()
    }

    /** O "?" no canto da página (no Display fica à esquerda: à direita já está a engrenagem do modo desenvolvedor). */
    fun botao(ctx: Context, tela: String, direita: Boolean = tela != "display"): View {
        val dp = ctx.resources.displayMetrics.density
        return TextView(ctx).apply {
            text = "?"; textSize = 16f; gravity = Gravity.CENTER
            setTextColor(0xFF8B93A7.toInt()); alpha = 0.45f
            contentDescription = "Ajuda desta tela"
            background = ctx.getDrawable(R.drawable.bolinha); backgroundTintList = android.content.res.ColorStateList.valueOf(0x22FFFFFF)
            setOnClickListener { mostrar(ctx, tela) }
            layoutParams = FrameLayout.LayoutParams((40 * dp).toInt(), (40 * dp).toInt(), Gravity.TOP or (if (direita) Gravity.END else Gravity.START))
                .apply { val m = (28 * dp).toInt(); setMargins(m, m, m, 0) }
        }
    }
}
