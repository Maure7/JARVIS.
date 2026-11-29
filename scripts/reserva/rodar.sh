#!/data/data/com.termux/files/usr/bin/bash
# MODO RESERVA: mantém o cérebro do JARVIS rodando no celular e sincroniza com o PC a cada 10 min.
# Só uma cópia por vez (arquivo .jarvis/rodar.pid).
cd "$HOME/jarvis" || exit 1
mkdir -p .jarvis
PIDF=.jarvis/rodar.pid
if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then echo "já está rodando"; exit 0; fi
echo $$ > "$PIDF"
termux-wake-lock 2>/dev/null
export JARVIS_RESERVA=1 JARVIS_HOST=127.0.0.1 JARVIS_PORT=7777 JARVIS_OBSIDIAN_COFRE="$HOME/jarvis/cofre" JARVIS_SEM_SESSAO=1 JARVIS_SEM_RAPIDO=1
SRV=""
iniciar() {
  [ -f .jarvis/servidor.log ] && [ "$(stat -c %s .jarvis/servidor.log)" -gt 2000000 ] && mv .jarvis/servidor.log .jarvis/servidor.log.1
  nohup node apps/core/src/server.mjs >> .jarvis/servidor.log 2>&1 &
  SRV=$!
  echo "$(date '+%F %T') servidor iniciado (pid $SRV)" >> .jarvis/rodar.log
}
parar() { [ -n "$SRV" ] && kill "$SRV" 2>/dev/null; wait "$SRV" 2>/dev/null; SRV=""; }
trap 'parar; rm -f "$PIDF"; exit 0' TERM INT
node scripts/reserva/sincronizar.mjs >> .jarvis/rodar.log 2>&1
iniciar
while true; do
  for i in $(seq 1 60); do   # 60 x 10 s = 10 min; confere o servidor a cada 10 s
    sleep 10
    if ! kill -0 "$SRV" 2>/dev/null; then echo "$(date '+%F %T') servidor caiu, reiniciando" >> .jarvis/rodar.log; iniciar; fi
  done
  node scripts/reserva/sincronizar.mjs >> .jarvis/rodar.log 2>&1
  if [ $? -eq 10 ]; then parar; iniciar; fi
  [ "$(stat -c %s .jarvis/rodar.log)" -gt 500000 ] && tail -n 300 .jarvis/rodar.log > .jarvis/rodar.tmp && mv .jarvis/rodar.tmp .jarvis/rodar.log
done
