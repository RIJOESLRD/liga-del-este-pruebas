#!/usr/bin/env python3
"""
Sube data/jugadores.json a Firestore (proyecto de Firebase de la liga), donde solo lo pueden leer
usuarios con sesión iniciada (ver las reglas de Firestore).

Necesita la llave de la cuenta de servicio de Firebase en la variable FIREBASE_SERVICE_ACCOUNT
(en GitHub: Settings → Secrets and variables → Actions). Sin la llave, no hace nada.
Requiere: pip install google-auth requests
"""
import json
import os
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCHIVO = os.path.join(ROOT, 'data', 'jugadores.json')
TROZO = 600_000  # caracteres por documento (Firestore admite ~1 MB por documento)


def main():
    llave = os.environ.get('FIREBASE_SERVICE_ACCOUNT', '').strip()
    if not llave:
        print('Sin FIREBASE_SERVICE_ACCOUNT: no se suben los jugadores a Firebase.')
        return 0
    if not os.path.exists(ARCHIVO):
        print('No existe data/jugadores.json: nada que subir.')
        return 0
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession
    info = json.loads(llave)
    cred = service_account.Credentials.from_service_account_info(info, scopes=['https://www.googleapis.com/auth/datastore'])
    s = AuthorizedSession(cred)
    base = f'https://firestore.googleapis.com/v1/projects/{info["project_id"]}/databases/(default)/documents/jugadores'
    with open(ARCHIVO, encoding='utf-8') as f:
        texto = json.dumps(json.load(f), ensure_ascii=False, separators=(',', ':'))
    trozos = [texto[i:i + TROZO] for i in range(0, len(texto), TROZO)] or ['']
    for i, t in enumerate(trozos):
        r = s.patch(f'{base}/parte-{i}', json={'fields': {'datos': {'stringValue': t}}}, timeout=60)
        r.raise_for_status()
    ahora = datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
    r = s.patch(f'{base}/lista', json={'fields': {'partes': {'integerValue': str(len(trozos))},
                                                  'actualizado': {'timestampValue': ahora}}}, timeout=60)
    r.raise_for_status()
    for i in range(len(trozos), len(trozos) + 5):  # borra trozos sobrantes de una versión más grande
        s.delete(f'{base}/parte-{i}', timeout=60)
    print(f'Jugadores subidos a Firebase: {len(texto):,} caracteres en {len(trozos)} parte(s).')
    return 0


if __name__ == '__main__':
    sys.exit(main())
