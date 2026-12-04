# Une note de 70 000 octets (au-delà de la limite de 65 534) et une note de 60 000 octets
# avec des accents (en dessous) ; plus une note juste sous la limite pour l'avertissement.
python3 -I -c "print('a' * 70000, end='')" > "$NOTES/Gros.txt"
python3 -I -c "
import sys
ligne = 'Une ligne de note ordinaire, avec des accents : é è à ç.\\n'
data = (ligne * 2000).encode()[:60000].decode('utf-8', 'ignore')
sys.stdout.write(data)" > "$NOTES/Moyenne.txt"
python3 -I -c "print('c' * 65530, end='')" > "$NOTES/Pleine.txt"
