#!/data/data/com.termux/files/usr/bin/bash
# INSTALAÇÃO DO MODO RESERVA (uma vez só). O PC copia esta pasta para o celular pelo cabo e
# digita no Termux:  bash /sdcard/Download/jarvis-reserva/instalar.sh
D=/sdcard/Download/jarvis-reserva
exec > >(tee "$D/instalar.log") 2>&1
echo "== JARVIS reserva: instalando ($(date)) =="
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get -y -o Dpkg::Options::=--force-confnew upgrade
apt-get -y -o Dpkg::Options::=--force-confnew install nodejs-lts || apt-get -y install nodejs
node -v || { echo "FALHOU: node não instalou"; echo ERRO > "$D/status.txt"; exit 1; }
mkdir -p "$HOME/jarvis/.jarvis" "$HOME/jarvis/scripts/reserva" "$HOME/.termux"
cp "$D/sincronizar.mjs" "$D/rodar.sh" "$HOME/jarvis/scripts/reserva/"
if [ -f "$D/env.reserva" ]; then
  cp "$D/env.reserva" "$HOME/jarvis/.env" && chmod 600 "$HOME/jarvis/.env" && rm -f "$D/env.reserva"
  echo ".env copiado para a pasta privada do Termux e apagado do armazenamento"
fi
grep -q '^JARVIS_PC_HOST=' "$HOME/jarvis/.env" && grep '^JARVIS_PC_HOST=' "$HOME/jarvis/.env" | cut -d= -f2 > "$HOME/jarvis/.jarvis/pc-host.txt"
# o app Jarvis Ponte liga a reserva pelo Termux (RUN_COMMAND): precisa desta permissão no Termux
touch "$HOME/.termux/termux.properties"
grep -q '^allow-external-apps' "$HOME/.termux/termux.properties" || echo "allow-external-apps = true" >> "$HOME/.termux/termux.properties"
termux-reload-settings 2>/dev/null
chmod +x "$HOME/jarvis/scripts/reserva/"*.sh
cd "$HOME/jarvis" && node scripts/reserva/sincronizar.mjs
nohup "$HOME/jarvis/scripts/reserva/rodar.sh" > /dev/null 2>&1 &
sleep 8
if curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:7777/status | grep -q 401; then
  echo "OK: cérebro reserva respondendo em 127.0.0.1:7777"; echo OK > "$D/status.txt"
else
  echo "ATENÇÃO: o servidor não respondeu ainda"; tail -n 30 "$HOME/jarvis/.jarvis/servidor.log"; echo SEM_RESPOSTA > "$D/status.txt"
fi
echo "== fim =="
