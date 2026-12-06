#!/usr/bin/env python3
"""Extraction des puzzles Lichess (domaine public) pour le module Fourchette.

Lit lichess_db_puzzle.csv.zst sur l'entrée standard (flux, sans tout stocker) et écrit
dans outils/contenu/cache/ :
  - fourchettes.csv : thème « fork », classement 600 à 1000, popularité >= 80, parties >= 500 ;
  - autres.csv      : mêmes filtres, sans le thème « fork » (distracteurs), 1 sur 40 environ.
Filtres du contrat 2.7 (« à ajuster »). Usage :
  curl -sS https://database.lichess.org/lichess_db_puzzle.csv.zst | python3 outils/contenu/extraire-puzzles.py
"""
import csv, io, sys, zlib, os
import zstandard

SORTIE = os.path.join(os.path.dirname(__file__), 'cache')
CLASSEMENT_MIN, CLASSEMENT_MAX, POPULARITE_MIN, PARTIES_MIN = 600, 1000, 80, 500

def main():
    os.makedirs(SORTIE, exist_ok=True)
    flux = io.TextIOWrapper(zstandard.ZstdDecompressor().stream_reader(sys.stdin.buffer), encoding='utf-8')
    lecteur = csv.reader(flux)
    entete = next(lecteur)
    i = {nom: k for k, nom in enumerate(entete)}
    total = n_f = n_a = 0
    with open(os.path.join(SORTIE, 'fourchettes.csv'), 'w', newline='') as ff, open(os.path.join(SORTIE, 'autres.csv'), 'w', newline='') as fa:
        wf, wa = csv.writer(ff), csv.writer(fa)
        wf.writerow(entete); wa.writerow(entete)
        for ligne in lecteur:
            total += 1
            try:
                classement, popularite, parties = int(ligne[i['Rating']]), int(ligne[i['Popularity']]), int(ligne[i['NbPlays']])
            except ValueError:
                continue
            if not (CLASSEMENT_MIN <= classement <= CLASSEMENT_MAX and popularite >= POPULARITE_MIN and parties >= PARTIES_MIN):
                continue
            themes = ligne[i['Themes']].split()
            if 'fork' in themes:
                wf.writerow(ligne); n_f += 1
            elif zlib.crc32(ligne[i['PuzzleId']].encode()) % 40 == 0:
                wa.writerow(ligne); n_a += 1
    print(f'{total} puzzles lus ; {n_f} fourchettes et {n_a} autres retenus.', file=sys.stderr)

if __name__ == '__main__':
    main()
