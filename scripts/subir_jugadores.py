#!/usr/bin/env python3
"""
Sube data/jugadores.json a Firestore (proyecto de Firebase de la liga), donde solo lo pueden leer
usuarios con sesión iniciada (ver las reglas de Firestore).

Entra como el usuario "actualizador" de Firebase Authentication (las reglas de Firestore solo le
permiten escribir la colección de jugadores). Sus datos van en los secretos de GitHub:
  FIREBASE_ACTUALIZADOR_CORREO y FIREBASE_ACTUALIZADOR_CLAVE
Sin esos secretos, no hace nada. Solo usa la biblioteca estándar de Python.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCHIVO = os.path.join(ROOT, 'data', 'jugadores.json')
TROZO = 600_000  # caracteres por documento (Firestore admite ~1 MB por documento)
# Datos públicos del proyecto (los mismos de js/data.js)
API_KEY = 'AIzaSyAZpE1uI27i79txpyMv10vT5c0zZUc7PNA'
PROYECTO = 'liga-del-este'


def pedir(metodo, url, cuerpo=None, token=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    req = urllib.request.Request(url, data=datos, method=metodo, headers={'Content-Type': 'application/json'})
    if token:
        req.add_header('Authorization', f'Bearer {token}')
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        if metodo == 'DELETE' and e.code == 404:
            return {}
        raise RuntimeError(f'{metodo} {url.split("?")[0]} → {e.code}: {e.read()[:300]!r}') from None


def main():
    correo = os.environ.get('FIREBASE_ACTUALIZADOR_CORREO', '').strip()
    clave = os.environ.get('FIREBASE_ACTUALIZADOR_CLAVE', '')
    if not correo or not clave:
        print('Sin los secretos del actualizador de Firebase: no se suben los jugadores.')
        return 0
    if not os.path.exists(ARCHIVO):
        print('No existe data/jugadores.json: nada que subir.')
        return 0
    sesion = pedir('POST', f'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={API_KEY}',
                   {'email': correo, 'password': clave, 'returnSecureToken': True})
    token = sesion['idToken']
    base = f'https://firestore.googleapis.com/v1/projects/{PROYECTO}/databases/(default)/documents/jugadores'
    with open(ARCHIVO, encoding='utf-8') as f:
        texto = json.dumps(json.load(f), ensure_ascii=False, separators=(',', ':'))
    trozos = [texto[i:i + TROZO] for i in range(0, len(texto), TROZO)] or ['']
    for i, t in enumerate(trozos):
        pedir('PATCH', f'{base}/parte-{i}', {'fields': {'datos': {'stringValue': t}}}, token)
    ahora = datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
    pedir('PATCH', f'{base}/lista', {'fields': {'partes': {'integerValue': str(len(trozos))},
                                                'actualizado': {'timestampValue': ahora}}}, token)
    for i in range(len(trozos), len(trozos) + 5):  # borra trozos sobrantes de una versión más grande
        pedir('DELETE', f'{base}/parte-{i}', token=token)
    print(f'Jugadores subidos a Firebase: {len(texto):,} caracteres en {len(trozos)} parte(s).')
    return 0


if __name__ == '__main__':
    sys.exit(main())
