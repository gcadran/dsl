# Commandes

```bash
#Installation visitor langium
npm i -D langium-visitor
```

## Interpréteur 
```bash
#Installation
npm i p5@1.11.3
npm i -D @types/p5@1.7.6

#Lancer l'interpréteur
npm run serve
```
## Compilateur (Arduino)
```bash
cd dsl
npm run build

# Vérifie seulement la syntaxe et la validation
node ./bin/cli.js parseAndValidate examples/square.rob

# Génère generated/square/square.ino (à ouvrir dans l'IDE Arduino -> Verify)
node ./bin/cli.js compile examples/square.rob
# Autre dossier de sortie : -d <dossier>   ('generate' est un alias de 'compile')
```
Avant de vérifier dans l'IDE Arduino : copier les dossiers de `compiler/Arduino Example/lib/` dans le dossier `libraries` de l'IDE.
Les broches du capteur à ultrasons (`RB_TRIG_PIN`, `RB_ECHO_PIN`) sont à adapter au robot en haut du `.ino`.
