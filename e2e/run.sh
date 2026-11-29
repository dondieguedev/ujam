#!/bin/bash
# Lance le serveur de test, exécute le scénario donné, puis arrête le serveur.
cd /home/claude/ujam/backend
node test/e2e-server.js > /tmp/e2e.log 2>&1 &
SRV=$!
for i in $(seq 1 60); do curl -s localhost:3100/api/health >/dev/null && break; sleep 1; done
cd /home/claude/ujam/e2e
python3 "$1" > "/tmp/$(basename $1 .py).log" 2>&1
echo "FIN" >> "/tmp/$(basename $1 .py).log"
kill $SRV
