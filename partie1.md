# Métamodèle RoboML — Partie 1

---

## Vue 1 — La structure du programme

Cette vue montre le « squelette » : ce qui contient quoi, du programme entier jusqu'aux instructions.

```mermaid
classDiagram
    direction LR
    class Program
    class EntryFunction
    class FunctionDecl {
        name: string
        returnType: ReturnType
    }
    class Variable {
        <<abstract>>
        name: string
        type: Type
    }
    class Parameter
    class Block
    class Statement {
        <<abstract>>
    }
    Program *-- "1" EntryFunction : entry
    Program *-- "0..*" FunctionDecl : functions
    EntryFunction *-- "1" Block : body
    FunctionDecl *-- "0..*" Parameter : parameters
    FunctionDecl *-- "1" Block : body
    Block *-- "0..*" Statement : statements
    Variable <|-- Parameter
```

### `Program` — le programme entier

C'est la brique de départ : tout le fichier. Elle contient exactement une fonction d'entrée, et autant de fonctions classiques qu'on veut.

### `EntryFunction` — la fonction d'entrée

Exemple : `let void entry () { … }`. C'est la fonction par laquelle le programme démarre. Elle n'a ni nom à choisir, ni paramètres, ni valeur renvoyée : elle contient seulement un corps.

- Le programme en contient exactement une (`1`) : le métamodèle garantit à lui seul qu'il y a toujours un point de départ, et un seul.
- Elle ne peut pas être appelée depuis le programme, car un appel de fonction ne peut désigner qu'une `FunctionDecl`.


### `FunctionDecl` — une fonction

Exemple : `let void square() { … }`. Une fonction porte :

- un **nom** (`square`) ;
- un **type de retour**, choisi dans la liste `ReturnType` : ce qu'elle renvoie une fois terminée. `void` signifie « rien » ;
- des **paramètres** : zéro, un ou plusieurs ;
- un **corps** : exactement un bloc d'instructions.

### `Parameter` — un paramètre de fonction

Une valeur que l'on donne à la fonction au moment de l'appeler. Par exemple, dans une fonction `avancer(number distance)`, `distance` est un paramètre. Il a un nom et un type.

### `Variable` — la catégorie « variable »

C'est une catégorie qui regroupe deux sortes de briques : les paramètres et les variables créées avec `var` (voir vue 2). Les deux ont un nom et un type, et les deux peuvent être utilisés dans un calcul.

Leur type est choisi dans la liste `Type`, qui ne contient pas `void` : une variable contient toujours une vraie valeur.


### `Block` — un bloc d'instructions

Une suite d'instructions entre accolades `{ … }`, exécutées dans l'ordre.

### `Statement` — la catégorie « instruction »

Une instruction est une ligne qui fait quelque chose : avancer, tourner, créer une variable, répéter… Le détail est dans la vue 2.

---

## Vue 2 — Les instructions


```mermaid
%%{init: {"class": {"nodeSpacing": 40, "rankSpacing": 130, "hideEmptyMembersBox": true}}}%%
classDiagram
    direction LR
    class Statement {
        <<abstract>>
    }
    class Variable {
        <<abstract>>
        name: string
        type: Type
    }
    class ConditionStructure {
        <<abstract>>
    }
    class Movement {
        direction: Direction
        unit: Unit
    }
    class Rotation {
        direction: RotationDirection
    }
    class SetSpeed {
        unit: Unit
    }
    class E1["Expression"]
    class E2["Expression"]
    class E3["Expression"]
    class E4["Expression"]
    class E5["Expression"]
    class E6["Expression"]
    class E7["Expression"]
    class E8["Expression"]
    class B1["Block"]
    class B2["Block"]
    class V1["Variable"]
    class F1["FunctionDecl"]
    <<abstract>> E1
    <<abstract>> E2
    <<abstract>> E3
    <<abstract>> E4
    <<abstract>> E5
    <<abstract>> E6
    <<abstract>> E7
    <<abstract>> E8
    <<abstract>> V1

    Statement <|-- VarDecl
    Variable <|-- VarDecl
    Statement <|-- Assignment
    Statement <|-- ConditionStructure
    ConditionStructure <|-- Loop
    ConditionStructure <|-- If
    Statement <|-- Return
    Statement <|-- Movement
    Statement <|-- Rotation
    Statement <|-- SetSpeed
    Statement <|-- FunctionCall

    VarDecl *-- "0..1" E1 : initialValue
    Assignment *-- "1" E2 : value
    Assignment --> "1" V1 : variable
    ConditionStructure *-- "1" E3 : condition
    ConditionStructure *-- "1" B1 : body
    If *-- "0..1" B2 : elseBlock
    Return *-- "0..1" E4 : value
    Movement *-- "1" E5 : distance
    Rotation *-- "1" E6 : angle
    SetSpeed *-- "1" E7 : speed
    FunctionCall --> "1" F1 : function
    FunctionCall *-- "0..*" E8 : arguments
```

### Famille 1 — Créer et modifier une variable

#### `VarDecl` — créer une variable

Exemple : `var number count = 0`.

- Elle porte un nom (`count`), un type (`number`) et une valeur de départ (`0`).
- **Pourquoi la valeur de départ est facultative (`0..1`) ?** Pour permettre de créer une variable et de lui donner une valeur plus tard (`var number x` puis `x = 5`).

#### `Assignment` — changer la valeur d'une variable

Exemple : `count = count + 1`.

Elle désigne une variable existante, et contient la nouvelle valeur.

### Famille 2 — Contrôler le déroulement du programme

#### `ConditionStructure` — la catégorie « structure de contrôle »

`Loop` et `If` ont la même forme : une **condition** (un calcul qui donne vrai ou faux) et un **corps** (un bloc d'instructions). Cette catégorie porte ces deux liens une seule fois, et `Loop` et `If` en héritent.

Elles restent deux briques distinctes, car elles ne font pas la même chose à l'exécution.

#### `Loop` — répéter tant qu'une condition est vraie

Exemple : `loop count < 5 { … }`.

Elle exécute son corps **encore et encore**, tant que la condition est vraie.

#### `If` — exécuter quelque chose seulement si une condition est vraie

Exemple : `if distance < 10 { … } else { … }`.

Elle exécute son corps **une seule fois**, si la condition est vraie. Elle a en plus un bloc « sinon » facultatif, car on n'a pas toujours besoin d'un « sinon ».

#### `Return` — terminer une fonction

Exemple : `return distance * 2`.

- Elle contient la valeur renvoyée mais est facultative; une fonction `void` peut simplement s'arrêter avec `return` sans rien renvoyer.

### Famille 3 — Piloter le robot

Les unités (mm, cm, m) ne sont pas des valeurs à part : elles appartiennent aux briques qui parlent au robot, c'est-à-dire `Movement`, `SetSpeed` et le capteur `GetDistance` (vue 3). On ne peut donc mettre une unité que là où elle a du sens : `Clock 30 in cm` ou `true in cm` sont impossibles.

#### `Movement` — déplacer le robot

Exemple : `Forward 30 in cm`.

- Elle porte une direction (choisie dans la liste `Direction`) et une unité (choisie dans la liste `Unit`), et contient une distance.
- La distance est une valeur quelconque, pas seulement un nombre : dans `Forward dist - 25 in cm`, la distance est `dist - 25` et l'unité est `cm`.

#### `Rotation` — faire tourner le robot sur lui-même

Exemple : `Clock 90`.

- Elle porte un sens (horaire ou anti-horaire) et contient un angle, toujours en degrés.
- Elle n'a pas d'unité : un angle en centimètres est impossible.

#### `SetSpeed` — régler la vitesse

Exemple : `setSpeed(150 in mm)`.

- Elle contient la vitesse et porte une unité : la vitesse est la distance parcourue par seconde dans cette unité (ici 150 mm par seconde).

### Famille 4 — Appeler une fonction

#### `FunctionCall` — appeler une fonction

Exemple : `square()`.

- Un appel de fonction peut s'utiliser de deux façons :
  - seul sur une ligne, comme une instruction : `square()` ;
  - au milieu d'un calcul, quand la fonction renvoie une valeur : `var number x = double(3)`.
- Elle appartient donc aux deux catégories, instruction et valeur.
- Elle désigne la fonction appelée et contient les valeurs qu'on lui donne (les « arguments »). Ces liens sont dessinés dans les schémas des vues 2 et 3.

---

## Vue 3 — Expressions

```mermaid
%%{init: {"class": {"nodeSpacing": 40, "rankSpacing": 130, "hideEmptyMembersBox": true}}}%%
classDiagram
    direction LR
    class Expression {
        <<abstract>>
    }
    class BinaryExpr {
        operator: BinaryOperator
    }
    class UnaryExpr {
        operator: UnaryOperator
    }
    class NumberLiteral {
        value: number
    }
    class BooleanLiteral {
        value: boolean
    }
    class SensorRead {
        <<abstract>>
    }
    class GetDistance {
        unit: Unit
    }
    class E1["Expression"]
    class E2["Expression"]
    class E3["Expression"]
    class E4["Expression"]
    class V1["Variable"]
    <<abstract>> E1
    <<abstract>> E2
    <<abstract>> E3
    <<abstract>> E4
    <<abstract>> V1

    Expression <|-- NumberLiteral
    Expression <|-- BooleanLiteral
    Expression <|-- SensorRead
    Expression <|-- BinaryExpr
    Expression <|-- UnaryExpr
    Expression <|-- VarRef
    Expression <|-- FunctionCall
    SensorRead <|-- GetDistance
    SensorRead <|-- GetTimestamp

    BinaryExpr *-- "1" E1 : left
    BinaryExpr *-- "1" E2 : right
    UnaryExpr *-- "1" E3 : operand
    VarRef --> "1" V1 : variable
    FunctionCall --> "1" FunctionDecl : function
    FunctionCall *-- "0..*" E4 : arguments
```

### Les valeurs simples

Ces briques ne contiennent rien d'autre : elles donnent directement une valeur.

#### `NumberLiteral` et `BooleanLiteral` — les valeurs écrites en dur

- `NumberLiteral` : un nombre écrit directement dans le programme, comme `150` ou `0`.
- `BooleanLiteral` : `true` (vrai) ou `false` (faux), écrit directement.

#### `SensorRead` — la catégorie « lecture de capteur »

Elle regroupe les deux capteurs du robot :

- `GetDistance` : la distance jusqu'à l'obstacle devant le robot. Elle porte l'unité dans laquelle on veut la mesure : `getDistance() in cm` ;
- `GetTimestamp` : le temps écoulé depuis le démarrage du programme, en millisecondes.

On utilise une catégorie pour ranger les capteurs ensemble. Cela permettra d'en ajouter un nouveau facilement si besoin.

### Les calculs

Ces briques combinent d'autres valeurs.

#### `BinaryExpr` — une opération à deux côtés

Exemples : `count + 1`, `count < 5`, `ready and safe`.

- Elle contient un côté gauche, un côté droit, et porte l'opération choisie dans la liste `BinaryOperator`.
- Chaque côté peut lui-même être un calcul : `(a + b) * 2` est une multiplication dont le côté gauche est une addition.

#### `UnaryExpr` — une opération à un seul côté

Exemples : `not ready` (le contraire d'un vrai/faux), `-distance` (l'opposé d'un nombre).

- Elle contient une seule valeur et porte l'opération choisie dans la liste `UnaryOperator`.

### Les renvois vers une autre partie du programme

Ces briques désignent (flèche simple) quelque chose qui a été créé ailleurs : une variable ou une fonction.

#### `VarRef` — utiliser une variable dans un calcul

Exemple : `count` dans `count < 5`.

- Elle désigne (flèche simple) une variable créée ailleurs : un paramètre ou une variable créée avec `var`, grâce à la catégorie `Variable` de la vue 1.
- Lors de l'exécution, elle sera remplacée par la valeur actuelle de la variable.

#### `FunctionCall` — appeler une fonction (détail)

Exemple : `double(3)`.

- Elle désigne la fonction appelée (flèche simple, car la fonction est définie ailleurs dans le programme).
- Elle contient les valeurs données à la fonction (les « arguments ») : zéro, une ou plusieurs.

---

## Vue 4 — Les listes de choix

```mermaid
classDiagram
    direction LR
    class Type {
        <<enumeration>>
        NUMBER
        BOOLEAN
    }
    class ReturnType {
        <<enumeration>>
        NUMBER
        BOOLEAN
        VOID
    }
    class Unit {
        <<enumeration>>
        MM
        CM
        M
    }
    class Direction {
        <<enumeration>>
        FORWARD
        BACKWARD
        LEFT
        RIGHT
    }
    class RotationDirection {
        <<enumeration>>
        CLOCK
        ANTICLOCK
    }
    class BinaryOperator {
        <<enumeration>>
        PLUS
        MINUS
        TIMES
        DIVIDE
        LESS
        LESS_EQUAL
        GREATER
        GREATER_EQUAL
        EQUAL
        NOT_EQUAL
        AND
        OR
    }
    class UnaryOperator {
        <<enumeration>>
        NOT
        NEGATE
    }
```

| Liste | Choix possibles | Explication |
|---|---|---|
| `Type` | `NUMBER`, `BOOLEAN` | Le genre de valeur d'une variable ou d'un paramètre : un nombre ou un vrai/faux. |
| `ReturnType` | `NUMBER`, `BOOLEAN`, `VOID` | Ce que renvoie une fonction : un nombre, un vrai/faux, ou « rien » (`VOID`). Seules les fonctions peuvent être `VOID`. |
| `Unit` | `MM`, `CM`, `M` | Les unités de distance, utilisées par `Movement`, `SetSpeed` et `GetDistance`. |
| `Direction` | `FORWARD`, `BACKWARD`, `LEFT`, `RIGHT` | Avant, arrière, et les deux côtés : le sujet demande les déplacements latéraux, que les roues du robot permettent. |
| `RotationDirection` | `CLOCK`, `ANTICLOCK` | Sens des aiguilles d'une montre, ou sens inverse. |
| `BinaryOperator` | `PLUS`, `MINUS`, `TIMES`, `DIVIDE` | Les quatre opérations de calcul. |
| | `LESS`, `LESS_EQUAL`, `GREATER`, `GREATER_EQUAL`, `EQUAL`, `NOT_EQUAL` | Les comparaisons : <, ≤, >, ≥, égal, différent. Elles donnent vrai ou faux. |
| | `AND`, `OR` | Combiner deux conditions : « et », « ou ». |
| `UnaryOperator` | `NOT`, `NEGATE` | Le contraire d'une condition, et l'opposé d'un nombre. |


---

## Résumé : le métamodèle en notation EBNF


Comment le lire :

| Symbole | Signification |
|---|---|
| `A ::= …` | A est composé de …. |
| `A ::= B \| C` | A est soit un B, soit un C. |
| `nom: X` | `nom` est une étiquette, `X` est ce qu'on y range. |
| `X`  | Exactement un X (obligatoire). |
| `X?` | Zéro ou un X (facultatif). |
| `X*` | Zéro, un ou plusieurs X. |
| `X+` | Un ou plusieurs X. |
| `->X` | Renvoie à un X créé ailleurs dans le programme (ex. : une variable déclarée plus haut). Sans `->`, le X est écrit dans la brique elle-même. |
| `ε` | Vide : la brique ne contient rien. |

```
(* Structure du programme *)
Program          ::= entry: EntryFunction  functions: FunctionDecl*
EntryFunction    ::= body: Block
FunctionDecl     ::= name: string  returnType: ReturnType  parameters: Parameter*  body: Block
Parameter        ::= name: string  type: Type
Block            ::= statements: Statement*
Variable         ::= Parameter | VarDecl

(* Instructions *)
Statement        ::= VarDecl | Assignment | ConditionStructure | Return
                   | Movement | Rotation | SetSpeed | FunctionCall

VarDecl          ::= name: string  type: Type  initialValue: Expression?
Assignment       ::= variable: ->Variable  value: Expression
ConditionStructure ::= Loop | If    (* les deux ont : condition: Expression  body: Block *)
Loop             ::= condition: Expression  body: Block
If               ::= condition: Expression  body: Block  elseBlock: Block?
Return           ::= value: Expression?
Movement         ::= direction: Direction  distance: Expression  unit: Unit
Rotation         ::= direction: RotationDirection  angle: Expression
SetSpeed         ::= speed: Expression  unit: Unit

(* Valeurs et calculs *)
Expression       ::= NumberLiteral | BooleanLiteral | SensorRead | BinaryExpr | UnaryExpr
                   | VarRef | FunctionCall

NumberLiteral    ::= value: number
BooleanLiteral   ::= value: boolean
SensorRead       ::= GetDistance | GetTimestamp
GetDistance      ::= unit: Unit
GetTimestamp     ::= ε
BinaryExpr       ::= left: Expression  operator: BinaryOperator  right: Expression
UnaryExpr        ::= operator: UnaryOperator  operand: Expression
VarRef           ::= variable: ->Variable
FunctionCall     ::= function: ->FunctionDecl  arguments: Expression*

(* Listes de choix *)
Type              ::= NUMBER | BOOLEAN
ReturnType        ::= NUMBER | BOOLEAN | VOID
Unit              ::= MM | CM | M
Direction         ::= FORWARD | BACKWARD | LEFT | RIGHT
RotationDirection ::= CLOCK | ANTICLOCK
BinaryOperator    ::= PLUS | MINUS | TIMES | DIVIDE
                    | LESS | LESS_EQUAL | GREATER | GREATER_EQUAL | EQUAL | NOT_EQUAL
                    | AND | OR
UnaryOperator     ::= NOT | NEGATE
```

---


## Vérification sur un exemple

Pour s'assurer que le métamodèle est complet, on redessine le programme du repo avec notre modèle, sous forme d'arbre.

### Exemple du sujet

```
let void entry () {
    setSpeed(150 in mm) // distance per second (here 150mm/s)
    var number count = 0
    loop count < 5
    {
        count = count + 1
        square()
    }
}

let void square(){
    Forward 30 in cm
    Clock 90
    Forward 300 in mm
    Clock 90
    Forward 30 in cm
    Clock 90
    Forward 300 in mm
    Clock 90
}
```

```
Program
├─ entry: EntryFunction                                  let void entry () { … }
│  └─ body: Block
│     ├─ SetSpeed  unit=MM                               setSpeed(150 in mm)
│     │  └─ speed: NumberLiteral  value=150
│     ├─ VarDecl  name="count", type=NUMBER              var number count = 0
│     │  └─ initialValue: NumberLiteral  value=0
│     └─ Loop                                            loop count < 5 { … }
│        ├─ condition: BinaryExpr  operator=LESS
│        │  ├─ left: VarRef ──► VarDecl "count"
│        │  └─ right: NumberLiteral  value=5
│        └─ body: Block
│           ├─ Assignment                                count = count + 1
│           │  ├─ variable ──► VarDecl "count"
│           │  └─ value: BinaryExpr  operator=PLUS
│           │     ├─ left: VarRef ──► VarDecl "count"
│           │     └─ right: NumberLiteral  value=1
│           └─ FunctionCall                              square()
│              ├─ function ──► FunctionDecl "square"
│              └─ arguments: (aucun)
│
└─ functions: FunctionDecl  name="square", returnType=VOID
   └─ body: Block
      ├─ Movement  direction=FORWARD, unit=CM            Forward 30 in cm
      │  └─ distance: NumberLiteral  value=30
      ├─ Rotation  direction=CLOCK                       Clock 90
      │  └─ angle: NumberLiteral  value=90
      ├─ Movement  direction=FORWARD, unit=MM            Forward 300 in mm
      │  └─ distance: NumberLiteral  value=300
      ├─ Rotation  direction=CLOCK                       Clock 90
      │  └─ angle: NumberLiteral  value=90
      ├─ Movement  direction=FORWARD, unit=CM            Forward 30 in cm
      │  └─ distance: NumberLiteral  value=30
      ├─ Rotation  direction=CLOCK                       Clock 90
      │  └─ angle: NumberLiteral  value=90
      ├─ Movement  direction=FORWARD, unit=MM            Forward 300 in mm
      │  └─ distance: NumberLiteral  value=300
      └─ Rotation  direction=CLOCK                       Clock 90
         └─ angle: NumberLiteral  value=90
```

**Résultat :** chaque ligne du programme trouve sa brique.

- Le commentaire `// distance per second…` n'apparaît pas dans l'arbre : c'est normal, il ne change rien au programme.
- `square()` désigne la fonction `square`, déclarée *après* `entry` : l'ordre des fonctions dans le fichier n'a pas d'importance.
- `Clock 90` n'a pas d'unité : l'angle est un simple nombre, toujours en degrés.

---

## Ajustements faits en partie 2 (grammaire Langium)

Le métamodèle est traduit tel quel dans `dsl/src/language/robo-ml.langium`, à trois ajustements près :

| Changement | Raison |
|---|---|
| `Number` → `NumberLiteral`, `Boolean` → `BooleanLiteral` | Langium génère du TypeScript : `Number` et `Boolean` entreraient en conflit avec les types natifs de JavaScript. |
| Les listes de choix prennent le mot écrit dans le programme (`'+'` au lieu de `PLUS`, `'cm'` au lieu de `CM`, `'Forward'` au lieu de `FORWARD`…) | La valeur stockée dans l'arbre est directement le symbole lu : aucune table de correspondance à maintenir. |
| `Statement` liste `Loop` et `If` au lieu de `ConditionStructure` | Langium demande de nommer les briques concrètes dans une union. `ConditionStructure` existe toujours : `Loop` et `If` en héritent. |

### Choix de syntaxe concrète

- Le mot `in` devant une unité est obligatoire partout : `Forward 30 in cm`, `setSpeed(150 in mm)`, `getDistance() in cm`. Le second exemple du sujet (`setSpeed(200 mm)`) s'écrit donc `setSpeed(200 in mm)`.
- `getDistance() in cm` garde son unité obligatoire. Pour l'utiliser directement dans un déplacement, il faut des parenthèses : `Forward (getDistance() in cm) in cm`.
- Priorité des opérateurs, de la plus faible à la plus forte : `or`, `and`, comparaisons, `+ -`, `* /`, `not` et `-` unaire.
- La règle `Program` impose exactement une fonction `entry`, placée n'importe où parmi les autres fonctions.

### Règles de validation (`robo-ml-validator.ts`)

1. **Erreur** : un appel de fonction doit donner autant d'arguments que la fonction a de paramètres.
2. **Erreur** : une fonction `void` (et `entry`) ne renvoie pas de valeur ; une fonction `number`/`boolean` doit renvoyer une valeur, et du bon type (`return true` est refusé dans une fonction `number`).
3. **Avertissement** : les noms de fonctions, variables et paramètres doivent être en camelCase.
