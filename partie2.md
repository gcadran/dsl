## Installation de l'environnement de développement & utilisation
```bash
#Installation langium
npm i -g yo@5.1.0 generator-langium@3.3.0

#Utilisation langium 
yo langium
```

On travaille désormais dans le projet Langium et plus particulièrement ici : /dsl/src/language/robo-ml.langium

Pour compiler la grammaire 
```bash
#dans le projet Langium
npm run langium:generate
npm run build
```

Pour vérifier les tests écrits dans /dsl/examples/, F5 dans /dsl et ensuite on ouvre le dossier des fichiers.rob tests.