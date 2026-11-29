package com.example.jarvisponte

/**
 * Para onde vão os pedidos do celular: o cérebro do PC ou, com o PC desligado, a cópia RESERVA
 * que roda neste próprio celular (Termux, em 127.0.0.1:7777). Quem decide é o PonteService.
 */
object Destino {
    const val RESERVA = "127.0.0.1"
    @Volatile var reserva = false
    fun host(cfg: Config): String = if (reserva) RESERVA else cfg.host
}
