#!/data/data/com.termux/files/usr/bin/bash
# OPCIONAL (não instalado): só para quem usar o app Termux:Boot. O normal é o app Jarvis Ponte
# ligar a reserva pelo Termux (RUN_COMMAND) quando o celular liga.
termux-wake-lock
nohup "$HOME/jarvis/scripts/reserva/rodar.sh" > /dev/null 2>&1 &
