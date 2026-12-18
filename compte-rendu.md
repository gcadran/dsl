# RoboML : compte-rendu

RoboML est un petit langage pour piloter un robot à quatre roues. Les fichiers ont l'extension `.rob`.

```
let void entry () {
    setSpeed(15 in cm)
    Forward 30 in cm
    Clock 90
}
```

## Installation (une fois)

Toutes les commandes de ce document se lancent **dans le dossier `dsl/dsl`** (celui qui contient `package.json`).

```powershell
npm install
npm run langium:generate
npm run langium:visitor
npm run build
```

`langium:generate` est à relancer après toute modification de la grammaire (car le code généré n'est pas dans Git), suivi de `langium:visitor` puis de `build`.

## Partie 1 : métamodèle

Les concepts du langage et leurs relations sont décrits dans [partie1.md](partie1.md) (diagrammes et explications).

## Partie 2 : grammaire et éditeur

| Fichier (dans `dsl/`) | Rôle |
|---|---|
| `src/language/robo-ml.langium` | grammaire |
| `src/language/robo-ml-validator.ts` | règles de validation |

Règles ajoutées :
- erreur si un appel n'a pas le bon nombre d'arguments ;
- erreur si une variable, un paramètre ou une fonction est déclaré deux fois ;
- avertissement si un nom n'est pas en camelCase ;
- avertissement si une variable n'a pas de valeur initiale (elle vaut `0` ou `false`).

**Essayer l'éditeur VS Code** : après `npm run build`, ouvrir le dossier `dsl/dsl` dans VS Code, appuyer sur **F5**, puis ouvrir `examples/` dans la nouvelle fenêtre. `errors.rob` contient des erreurs volontaires.

## Partie 3 : sémantique

Les trois visiteurs sont dans `dsl/src/semantics/` :

| Fichier | Rôle |
|---|---|
| `type-checker.ts` | vérifie les types et les `return`, dans l'éditeur et avant l'exécution |
| `interpreter.ts` | exécute le programme sur le simulateur |
| `compiler.ts` | traduit le programme en code Arduino |

`robo-ml-visitor.ts` et `robo-ml-accept-weaver.ts` sont générés par `langium-visitor` : ne pas les modifier à la main.

### Interpréteur (simulateur web)

```powershell
npm run serve
```

Ouvrir l'adresse affichée (http://localhost:5173), attendre que les boutons ne soient plus grisés, puis cliquer sur **Execute Simulation**.


Fonctionnement : la simulation est calculée en entier, puis rejouée dans la page (serveur : `src/language/main-browser.ts`, page : `src/web/setup.ts`).

Choix faits :
- le robot tourne à 90°/s et s'arrête devant les murs ;
- `getDistance()` mesure depuis l'avant du robot, `getTimestamp()` donne le temps simulé en millisecondes ;
- une boucle sans fin est autorisée : le calcul s'arrête sans erreur après 100 000 étapes ;
- une récursion de plus de 500 appels imbriqués est une erreur.

### Compilateur (Arduino)

```powershell
npm run build
node ./bin/cli.js parseAndValidate examples/square.rob
node ./bin/cli.js compile examples/square.rob
```

`parseAndValidate` vérifie sans rien générer. `compile` produit `generated/square/square.ino` (option `-d <dossier>` pour changer de dossier).

Sur le robot :
1. copier les dossiers de `compiler/Arduino Example/lib/` (à la racine du dépôt) dans le dossier `libraries` de l'IDE Arduino ;
2. ouvrir le `.ino`, adapter au besoin les broches du capteur (`RB_TRIG_PIN`, `RB_ECHO_PIN`) ;
3. **Vérifier**, puis **Téléverser**.

## Exemples (`dsl/examples/`)

| Fichier | Contenu |
|---|---|
| `square.rob`, `obstacle.rob` | exemples du sujet |
| `spirale.rob` | spirale de 8 lignes |
| `allerRetour.rob`, `calibration.rob`, `rotation.rob` | essais sur le vrai robot |
| `errors.rob` | erreurs volontaires |

## Tests

```powershell
npm test
```

## Limites connues

- Arduino : un déplacement de plus de 65 secondes a une durée fausse (par exemple 2 m à la vitesse par défaut de 30 mm/s). Utiliser `setSpeed`.
- La vérification ne contrôle pas que tous les chemins d'une fonction ont un `return`.
- Une variable utilisée avant sa déclaration n'est pas signalée dans l'éditeur.
