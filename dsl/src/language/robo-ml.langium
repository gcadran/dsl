grammar RoboMl

// =====================================================================
//  Métamodèle (syntaxe abstraite) — traduction de metamodele.md
// =====================================================================

// ---- Vue 1 : structure du programme ---------------------------------

interface Program {
    entry: EntryFunction
    functions: FunctionDecl[]
}

interface EntryFunction {
    body: Block
}

interface FunctionDecl {
    name: string
    returnType: ReturnType
    parameters: Parameter[]
    body: Block
}

interface Parameter {
    name: string
    type: Type
}

interface Block {
    statements: Statement[]
}

type Variable = Parameter | VarDecl

// ---- Vue 2 : instructions -------------------------------------------

// Loop et If héritent de ConditionStructure (voir plus bas) ; Langium
// demande de les lister eux-mêmes dans l'union.
type Statement = VarDecl | Assignment | Loop | If | Return
               | Movement | Rotation | SetSpeed | FunctionCall

interface VarDecl {
    name: string
    type: Type
    initialValue?: Expression
}

interface Assignment {
    variable: @Variable
    value: Expression
}

interface ConditionStructure {
    condition: Expression
    body: Block
}

interface Loop extends ConditionStructure {}

interface If extends ConditionStructure {
    elseBlock?: Block
}

interface Return {
    value?: Expression
}

interface Movement {
    direction: Direction
    distance: Expression
    unit: Unit
}

interface Rotation {
    direction: RotationDirection
    angle: Expression
}

interface SetSpeed {
    speed: Expression
    unit: Unit
}

interface FunctionCall {
    function: @FunctionDecl
    arguments: Expression[]
}

// ---- Vue 3 : expressions --------------------------------------------

type Expression = NumberLiteral | BooleanLiteral | SensorRead
                | BinaryExpr | UnaryExpr | VarRef | FunctionCall

interface NumberLiteral {
    value: number
}

interface BooleanLiteral {
    value: boolean
}

type SensorRead = GetDistance | GetTimestamp

interface GetDistance {
    unit: Unit
}

interface GetTimestamp {}

interface BinaryExpr {
    left: Expression
    operator: BinaryOperator
    right: Expression
}

interface UnaryExpr {
    operator: UnaryOperator
    operand: Expression
}

interface VarRef {
    variable: @Variable
}

// ---- Vue 4 : listes de choix ----------------------------------------
// Chaque valeur est directement le mot écrit dans le programme.

type Type              = 'number' | 'boolean'
type ReturnType        = 'number' | 'boolean' | 'void'
type Unit              = 'mm' | 'cm' | 'm'
type Direction         = 'Forward' | 'Backward' | 'Left' | 'Right'
type RotationDirection = 'Clock' | 'Anticlock'
type BinaryOperator    = '+' | '-' | '*' | '/'
                       | '<' | '<=' | '>' | '>=' | '==' | '!='
                       | 'and' | 'or'
type UnaryOperator     = 'not' | '-'


// =====================================================================
//  Grammaire (syntaxe concrète)
// =====================================================================

// ---- Structure du programme -----------------------------------------

// Exactement une fonction d'entrée, placée n'importe où parmi les autres.
entry Program returns Program:
    functions+=FunctionDecl* entry=EntryFunction functions+=FunctionDecl*;

EntryFunction returns EntryFunction:
    'let' 'void' 'entry' '(' ')' body=Block;

FunctionDecl returns FunctionDecl:
    'let' returnType=('number' | 'boolean' | 'void') name=ID
    '(' (parameters+=Parameter (',' parameters+=Parameter)*)? ')'
    body=Block;

Parameter returns Parameter:
    type=('number' | 'boolean') name=ID;

Block returns Block:
    {Block} '{' statements+=Statement* '}';

// ---- Instructions ---------------------------------------------------

Statement returns Statement:
    VarDecl | Assignment | Loop | If | Return
    | Movement | Rotation | SetSpeed | FunctionCall;

VarDecl returns VarDecl:
    'var' type=('number' | 'boolean') name=ID ('=' initialValue=Expression)?;

Assignment returns Assignment:
    variable=[Variable:ID] '=' value=Expression;

Loop returns Loop:
    'loop' condition=Expression body=Block;

If returns If:
    'if' condition=Expression body=Block ('else' elseBlock=Block)?;

Return returns Return:
    {Return} 'return' value=Expression?;

// Le mot « in » est facultatif : « Forward 30 in cm » ou « Forward 30 cm ».
Movement returns Movement:
    direction=('Forward' | 'Backward' | 'Left' | 'Right')
    distance=Expression 'in'? unit=('mm' | 'cm' | 'm');

// L'angle est toujours en degrés : pas d'unité.
Rotation returns Rotation:
    direction=('Clock' | 'Anticlock') angle=Expression;

SetSpeed returns SetSpeed:
    'setSpeed' '(' speed=Expression 'in'? unit=('mm' | 'cm' | 'm') ')';

FunctionCall returns FunctionCall:
    function=[FunctionDecl:ID] '(' (arguments+=Expression (',' arguments+=Expression)*)? ')';

// ---- Expressions ----------------------------------------------------
// Une règle par niveau de priorité, de la plus faible à la plus forte.
// {BinaryExpr.left=current} : ce qui a été lu jusqu'ici devient le côté
// gauche d'une nouvelle opération.

Expression returns Expression:
    Or;

Or returns Expression:
    And ({BinaryExpr.left=current} operator='or' right=And)*;

And returns Expression:
    Comparison ({BinaryExpr.left=current} operator='and' right=Comparison)*;

Comparison returns Expression:
    Additive ({BinaryExpr.left=current} operator=('<' | '<=' | '>' | '>=' | '==' | '!=') right=Additive)*;

Additive returns Expression:
    Multiplicative ({BinaryExpr.left=current} operator=('+' | '-') right=Multiplicative)*;

Multiplicative returns Expression:
    Unary ({BinaryExpr.left=current} operator=('*' | '/') right=Unary)*;

Unary returns Expression:
    {UnaryExpr} operator=('not' | '-') operand=Unary
    | Primary;

Primary returns Expression:
    '(' Expression ')'
    | NumberLiteral
    | BooleanLiteral
    | GetDistance
    | GetTimestamp
    | FunctionCall
    | VarRef;

NumberLiteral returns NumberLiteral:
    value=NUMBER;

BooleanLiteral returns BooleanLiteral:
    {BooleanLiteral} (value?='true' | 'false');

GetDistance returns GetDistance:
    'getDistance' '(' ')' 'in' unit=('mm' | 'cm' | 'm');

GetTimestamp returns GetTimestamp:
    {GetTimestamp} 'getTimestamp' '(' ')';

VarRef returns VarRef:
    variable=[Variable:ID];

// ---- Terminaux ------------------------------------------------------

hidden terminal WS: /\s+/;
terminal ID: /[_a-zA-Z][\w_]*/;
terminal NUMBER returns number: /[0-9]+(\.[0-9]+)?/;

hidden terminal ML_COMMENT: /\/\*[\s\S]*?\*\//;
hidden terminal SL_COMMENT: /\/\/[^\n\r]*/;
