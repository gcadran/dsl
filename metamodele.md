# Métamodèle RoboML — Partie 1

---

## Vue 1 — La structure du programme

Cette vue montre le « squelette » : ce qui contient quoi, du programme entier jusqu'aux instructions.

```mermaid
classDiagram
    direction LR
    class Program
    class FunctionDecl {
        name: string
        returnType: Type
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
    Program *-- "0..*" FunctionDecl : functions
    FunctionDecl *-- "0..*" Parameter : parameters
    FunctionDecl *-- "1" Block : body
    Block *-- "0..*" Statement : statements
    Variable <|-- Parameter
```

### `Program` — le programme entier

C'est la brique de départ : tout le fichier. Elle contient **uniquement des fonctions**, autant qu'on veut.

- **Pourquoi seulement des fonctions ?** Dans les exemples du sujet, aucune instruction n'est écrite en dehors d'une fonction. Le programme démarre par la fonction nommée `entry`.
- **Pourquoi « entry » n'apparaît pas dans le diagramme ?** Le diagramme décrit quelles briques existent et comment elles s'emboîtent, pas toutes les règles du langage. La règle « il doit exister une fonction `entry` » sera vérifiée en partie 2, dans les règles de validation.

### `FunctionDecl` — une fonction

Exemple : `let void square() { … }`. Une fonction porte :

- un **nom** (`square`) ;
- un **type de retour** : ce qu'elle renvoie une fois terminée. `void` signifie « rien » ;
- des **paramètres** : zéro, un ou plusieurs ;
- un **corps** : exactement un bloc d'instructions.

### `Parameter` — un paramètre de fonction

Une valeur que l'on donne à la fonction au moment de l'appeler. Par exemple, dans une fonction `avancer(number distance)`, `distance` est un paramètre. Il a un nom et un type.

### `Variable` — la catégorie « variable »

C'est une catégorie qui regroupe **deux sortes de briques** : les paramètres et les variables créées avec `var` (voir vue 2). Les deux ont un nom et un type, et les deux peuvent être utilisés dans un calcul.

- **Pourquoi cette catégorie ?** Quand on écrit `count` dans un calcul, `count` peut être un paramètre ou une variable créée avec `var`. Grâce à la catégorie commune, on peut dire simplement « ce nom désigne une variable », sans se soucier de laquelle des deux sortes il s'agit.

### `Block` — un bloc d'instructions

Une suite d'instructions entre accolades `{ … }`, exécutées dans l'ordre.

- **Pourquoi en faire une brique ?** Le même besoin revient à plusieurs endroits : le corps d'une fonction, le corps d'une boucle, les deux branches d'un « si… sinon ». On le définit une seule fois et on le réutilise partout.

### `Statement` — la catégorie « instruction »

Une instruction est une ligne qui **fait quelque chose** : avancer, tourner, créer une variable, répéter… Le détail est dans la vue 2.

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
    class Movement {
        direction: Direction
    }
    class Rotation {
        direction: RotationDirection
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
    class B3["Block"]
    class V1["Variable"]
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
    Statement <|-- Loop
    Statement <|-- If
    Statement <|-- Return
    Statement <|-- Movement
    Statement <|-- Rotation
    Statement <|-- SetSpeed
    Statement <|-- FunctionCall

    VarDecl *-- "0..1" E1 : initialValue
    Assignment *-- "1" E2 : value
    Assignment --> "1" V1 : variable
    Loop *-- "1" E3 : condition
    Loop *-- "1" B1 : body
    If *-- "1" E4 : condition
    If *-- "1" B2 : thenBlock
    If *-- "0..1" B3 : elseBlock
    Return *-- "0..1" E5 : value
    Movement *-- "1" E6 : distance
    Rotation *-- "1" E7 : angle
    SetSpeed *-- "1" E8 : speed
```

### Famille 1 — Créer et modifier une variable

#### `VarDecl` — créer une variable

Exemple : `var number count = 0`.

- Elle porte un **nom** (`count`), un **type** (`number`) et une **valeur de départ** (`0`).
- **Pourquoi deux triangles ?** Cette brique est à la fois **une instruction** (c'est une ligne du programme) et **une variable** (on peut ensuite l'utiliser dans des calculs). Elle appartient donc aux deux catégories.
- **Pourquoi la valeur de départ est facultative (`0..1`) ?** Pour permettre de créer une variable et de lui donner une valeur plus tard (`var number x` puis `x = 5`). Ce choix peut être changé si vous préférez l'imposer.

#### `Assignment` — changer la valeur d'une variable

Exemple : `count = count + 1`.

- Elle **désigne** (flèche simple) une variable existante, et **contient** (losange) la nouvelle valeur.
- **Pourquoi une flèche simple vers la variable, et pas un losange ?** La variable n'est pas créée par cette ligne : elle existe déjà ailleurs. L'affectation se contente de la *nommer*, comme un renvoi « voir plus haut ». En revanche, le calcul `count + 1` n'existe que dans cette ligne : il en fait partie, d'où le losange.

### Famille 2 — Contrôler le déroulement du programme

#### `Loop` — répéter tant qu'une condition est vraie

Exemple : `loop count < 5 { … }`.

- Elle contient une **condition** (un calcul qui donne vrai ou faux) et un **bloc** à répéter.
- **Pourquoi une seule sorte de boucle ?** « Répéter N fois » peut s'écrire avec un compteur, comme le fait l'exemple 1. Une seule sorte de boucle suffit et garde le langage simple.

#### `If` — exécuter quelque chose seulement si une condition est vraie

Exemple : `if distance < 10 { … } else { … }`.

- Elle contient une **condition**, un **bloc « alors »** obligatoire, et un **bloc « sinon »** facultatif (`0..1`), car on n'a pas toujours besoin d'un « sinon ».
- Cette instruction n'apparaît pas dans les exemples, mais le sujet impose les conditions.

#### `Return` — terminer une fonction

Exemple : `return distance * 2`.

- Elle contient la **valeur renvoyée**, facultative : une fonction `void` peut simplement s'arrêter avec `return` sans rien renvoyer.

### Famille 3 — Piloter le robot

#### `Movement` — déplacer le robot

Exemple : `Forward 30 in cm`.

- Elle porte une **direction** (choisie dans la liste `Direction`) et contient une **distance**.
- La distance est une valeur quelconque, pas seulement un nombre : `Forward dist - 25 in cm` est donc possible.

#### `Rotation` — faire tourner le robot sur lui-même

Exemple : `Clock 90`.

- Elle porte un **sens** (horaire ou anti-horaire) et contient un **angle** en degrés.

#### `SetSpeed` — régler la vitesse

Exemple : `setSpeed(150 in mm)`.

- Elle contient la **vitesse**, c'est-à-dire la distance parcourue par seconde.

### Famille 4 — Appeler une fonction

#### `FunctionCall` — appeler une fonction

Exemple : `square()`.

- **Pourquoi elle apparaît ici et dans la vue 3 ?** Un appel de fonction peut s'utiliser de deux façons :
  - seul sur une ligne, comme une instruction : `square()` ;
  - au milieu d'un calcul, quand la fonction renvoie une valeur : `var number x = double(3)`.
- Elle appartient donc aux deux catégories, instruction et valeur. Son contenu est détaillé dans la vue 3.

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
    class Number {
        value: number
    }
    class Boolean {
        value: boolean
    }
    class UnitExpr {
        unit: Unit
    }
    class SensorRead {
        <<abstract>>
    }
    class E1["Expression"]
    class E2["Expression"]
    class E3["Expression"]
    class E4["Expression"]
    class E5["Expression"]
    class V1["Variable"]
    <<abstract>> E1
    <<abstract>> E2
    <<abstract>> E3
    <<abstract>> E4
    <<abstract>> E5
    <<abstract>> V1

    Expression <|-- Number
    Expression <|-- Boolean
    Expression <|-- SensorRead
    Expression <|-- BinaryExpr
    Expression <|-- UnaryExpr
    Expression <|-- UnitExpr
    Expression <|-- VarRef
    Expression <|-- FunctionCall
    SensorRead <|-- GetDistance
    SensorRead <|-- GetTimestamp

    BinaryExpr *-- "1" E1 : left
    BinaryExpr *-- "1" E2 : right
    UnaryExpr *-- "1" E3 : operand
    UnitExpr *-- "1" E4 : value
    VarRef --> "1" V1 : variable
    FunctionCall --> "1" FunctionDecl : function
    FunctionCall *-- "0..*" E5 : arguments
```

### Les valeurs simples

Ces briques ne contiennent rien d'autre : elles donnent directement une valeur.

#### `Number` et `Boolean` — les valeurs écrites en dur

- `Number` : un nombre écrit directement dans le programme, comme `150` ou `0`.
- `Boolean` : `true` (vrai) ou `false` (faux), écrit directement.

#### `SensorRead` — la catégorie « lecture de capteur »

Elle regroupe les deux capteurs du robot :

- `GetDistance` : la distance jusqu'à l'obstacle devant le robot (capteur à ultrasons) ;
- `GetTimestamp` : le temps écoulé depuis le démarrage du programme, en millisecondes.

On utilise une catégorie pour ranger les capteurs ensemble. Cela permettra d'en ajouter un nouveau facilement si besoin.

### Les calculs

Ces briques combinent d'autres valeurs.

#### `BinaryExpr` — une opération à deux côtés

Exemples : `count + 1`, `count < 5`, `ready and safe`.

- Elle contient un **côté gauche**, un **côté droit**, et porte l'**opération** choisie dans la liste `BinaryOperator`.
- Chaque côté peut lui-même être un calcul : `(a + b) * 2` est une multiplication dont le côté gauche est une addition.

#### `UnaryExpr` — une opération à un seul côté

Exemples : `not ready` (le contraire d'un vrai/faux), `-distance` (l'opposé d'un nombre).

- Elle contient **une seule valeur** et porte l'opération choisie dans la liste `UnaryOperator`.

#### `UnitExpr` — une valeur avec son unité

Exemples : `150 in mm`, `dist - 25 in cm`, `getDistance() in cm`.

- Elle contient **une valeur** et porte **une unité** choisie dans la liste `Unit`.
- **Pourquoi elle contient une valeur quelconque, et pas seulement un nombre ?** Pour que l'unité puisse s'appliquer au résultat d'un calcul ou d'une lecture de capteur, comme dans l'exemple 2 du sujet.

### Les renvois vers une autre partie du programme

Ces briques **désignent** (flèche simple) quelque chose qui a été créé ailleurs : une variable ou une fonction.

#### `VarRef` — utiliser une variable dans un calcul

Exemple : `count` dans `count < 5`.

- Elle désigne (flèche simple) une variable créée ailleurs : un paramètre ou une variable créée avec `var`, grâce à la catégorie `Variable` de la vue 1.
- Lors de l'exécution, elle sera remplacée par la valeur actuelle de la variable.

#### `FunctionCall` — appeler une fonction (détail)

Exemple : `double(3)`.

- Elle **désigne** la fonction appelée (flèche simple, car la fonction est définie ailleurs dans le programme).
- Elle **contient** les valeurs données à la fonction (les « arguments ») : zéro, une ou plusieurs.

---

## Vue 4 — Les listes de choix

```mermaid
classDiagram
    direction LR
    class Type {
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
| `Type` | `NUMBER`, `BOOLEAN`, `VOID` | Le genre de valeur : un nombre, un vrai/faux, ou « rien ». `VOID` ne sert qu'aux fonctions qui ne renvoient rien. |
| `Unit` | `MM`, `CM`, `M` | Les unités de distance. |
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
Program        ::= functions: FunctionDecl*
FunctionDecl   ::= name: string  returnType: Type  parameters: Parameter*  body: Block
Parameter      ::= name: string  type: Type
Block          ::= statements: Statement*
Variable       ::= Parameter | VarDecl

(* Instructions *)
Statement      ::= VarDecl | Assignment | Loop | If | Return
                 | Movement | Rotation | SetSpeed | FunctionCall

VarDecl        ::= name: string  type: Type  initialValue: Expression?
Assignment     ::= variable: ->Variable  value: Expression
Loop           ::= condition: Expression  body: Block
If             ::= condition: Expression  thenBlock: Block  elseBlock: Block?
Return         ::= value: Expression?
Movement       ::= direction: Direction  distance: Expression
Rotation       ::= direction: RotationDirection  angle: Expression
SetSpeed       ::= speed: Expression

(* Valeurs et calculs *)
Expression     ::= Number | Boolean | SensorRead | BinaryExpr | UnaryExpr
                 | UnitExpr | VarRef | FunctionCall

Number         ::= value: number
Boolean        ::= value: boolean
SensorRead     ::= GetDistance | GetTimestamp
GetDistance    ::= ε
GetTimestamp   ::= ε
BinaryExpr     ::= left: Expression  operator: BinaryOperator  right: Expression
UnaryExpr      ::= operator: UnaryOperator  operand: Expression
UnitExpr       ::= value: Expression  unit: Unit
VarRef         ::= variable: ->Variable
FunctionCall   ::= function: ->FunctionDecl  arguments: Expression*

(* Listes de choix *)
Type              ::= NUMBER | BOOLEAN | VOID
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
├─ functions: FunctionDecl  name="entry", returnType=VOID
│  └─ body: Block
│     ├─ SetSpeed                                        setSpeed(150 in mm)
│     │  └─ speed: UnitExpr  unit=MM
│     │     └─ value: Number  value=150
│     ├─ VarDecl  name="count", type=NUMBER              var number count = 0
│     │  └─ initialValue: Number  value=0
│     └─ Loop                                            loop count < 5 { … }
│        ├─ condition: BinaryExpr  operator=LESS
│        │  ├─ left: VarRef ──► VarDecl "count"
│        │  └─ right: Number  value=5
│        └─ body: Block
│           ├─ Assignment                                count = count + 1
│           │  ├─ variable ──► VarDecl "count"
│           │  └─ value: BinaryExpr  operator=PLUS
│           │     ├─ left: VarRef ──► VarDecl "count"
│           │     └─ right: Number  value=1
│           └─ FunctionCall                              square()
│              ├─ function ──► FunctionDecl "square"
│              └─ arguments: (aucun)
│
└─ functions: FunctionDecl  name="square", returnType=VOID
   └─ body: Block
      ├─ Movement  direction=FORWARD                     Forward 30 in cm
      │  └─ distance: UnitExpr  unit=CM
      │     └─ value: Number  value=30
      ├─ Rotation  direction=CLOCK                       Clock 90
      │  └─ angle: Number  value=90
      ├─ Movement  direction=FORWARD                     Forward 300 in mm
      │  └─ distance: UnitExpr  unit=MM
      │     └─ value: Number  value=300
      ├─ Rotation  direction=CLOCK                       Clock 90
      │  └─ angle: Number  value=90
      ├─ Movement  direction=FORWARD                     Forward 30 in cm
      │  └─ distance: UnitExpr  unit=CM
      │     └─ value: Number  value=30
      ├─ Rotation  direction=CLOCK                       Clock 90
      │  └─ angle: Number  value=90
      ├─ Movement  direction=FORWARD                     Forward 300 in mm
      │  └─ distance: UnitExpr  unit=MM
      │     └─ value: Number  value=300
      └─ Rotation  direction=CLOCK                       Clock 90
         └─ angle: Number  value=90
```

**Résultat :** chaque ligne du programme trouve sa brique.

- Le commentaire `// distance per second…` n'apparaît pas dans l'arbre : c'est normal, il ne change rien au programme.
- `square()` désigne la fonction `square`, déclarée *après* `entry` : l'ordre des fonctions dans le fichier n'a pas d'importance.
- `Clock 90` n'a pas d'unité : l'angle est un simple nombre, en degrés (choix n° 5).
