import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function negative(
    text: string,
    strict: boolean,
    rule: "grammar-syntax" | "restricted-identifier" | "formal-parameters" = "grammar-syntax",
): void {
    let effects = 0;
    const unit = {
        id: "grammar-boundary",
        text: (strict ? "'use strict';" : "") + "console.log('must not run');" + text,
    };
    const prepared = prepareBoundedScript(
        unit,
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(
        prepared.kind === "blocked" &&
            prepared.rejection.kind === "syntax-error" &&
            prepared.rejection.ruleCode === rule,
        "certified: " + unit.text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
for (const text of [
    "try{}catch(x){let x;}var q=;",
    "var q=;try{}catch(x){let x;}",
    "/* var /* x */ =1; */",
    "(yield x)=1;",
    "[object Object];",
    "[a;b];",
    "function f(a;b){}",
    "function f(a b){}",
    "({#x(){return this.#missing}});",
    "({get a import(x){}});",
    "switch(value){let q;case 0:let q;}",
    "switch(){case 0:let q;case 1:let q;}",
    "({x++;y=function(){let q;let q;};});",
    "class C{x=42\n*gen(){let q;let q;}}",
    "class C extends (x)=>{let q;let q;}{}",
    "function f,g(){let q;let q;}",
    "for(;;a;function(){let q;let q;}){}",
    "for(x of [],function(){let q;let q;}){}",
    "try{}catch(x=function(){let q;let q;}){}",
    "try{}catch([x]=function(){let q;let q;}){}",
    "try{}catch(){let q;let q;}",
    "{let q;let q;",
    "class=function(){let q;let q;};",
    "(a;function(){let q;let q;});",
    "while(false)async function f(){};class C{#x;#x;}",
    "a?.b`x${function(){let x;let x;}}y`;",
    "(...function(){let q;let q;});",
    "x y;let q;let q;",
    "for await(x of[]){}let q;let q;",
    "const x;let q;let q;",
    "({#x(){}});let q;let q;",
    "class C extends(o)=>[o.#foo]{#foo;}",
    "class C extends(o)=>{x:o.#foo}{#foo;}",
    "({async function foo(bar){let bar;}});",
    "class Foo{async function foo(bar){let bar;}}",
    "x y;/(/;",
    "x y;",
    "while(false)async function f(){};return;",
    "({x;});",
    "({x;;;y;});",
    "({x++;x*2;});",
    "({x=0;x+=1;});",
    "({var x=0;x+=1;});",
    "for(x in {items;}){}",
    "for(var x=0;x<2;{x++;x*2;}){}",
    "for({var x=0;x+=1;}x<2;x++){}",
    'class C{x="string"\n[0](){}}',
    "class C{x=42\n*gen(){}}",
    "class C{x=42\n*gen(){return 1;}}",
    "class C{{var x=1;}}",
    "class C extends ()=>{}{}",
    "class C extends x=>x{}",
    "class C extends async ()=>{}{}",
    "class C extends async x=>x{}",
    "class C{#x;m(){return #x in ()=>{};}}",
    "async\n(x)=>x;",
    "\\u0061sync(x)=>x;",
    "var f=()=>{}==1;",
    "class C{x=()=>{}==arguments;}",
    "class C{x=()=>{}==super();}",
    "function f,g(){}",
    "function f,g,h(a){return a;}",
    "function obj.f(){}",
    "function obj.inner.f(a){return a;}",
    "var f=function a.b(){};",
    "async function f,g(){}",
    "function* f,g(){}",
    "async function f(){class C{static{await 0;}}}",
    "#field;",
    "class C{#field;m(){#field;}}",
    "var x=#field;",
    "var x=1 var y=2;",
    "let x=1 let y=2;",
    "'a' 'b';",
    "1 2;",
    "/x/ y;",
    "/./\\u0067;",
    "async function f(){await /x/ y;}",
    "class C{x y}",
    "class C{x=1 y=2}",
    "class C{static x=1 static y=2}",
    "class C{#x=1 #y=2}",
    "({a:1 b:2});",
    "({a b});",
    "({a:1 ...b});",
    "({a(){} b(){}});",
    "({g\\u0065t m(){}});",
    "({s\\u0065t m(v){}});",
    "({a\\u0073ync m(){}});",
    "({a\\u0073ync *m(){}});",
    "class C{g\\u0065t m(){}}",
    "class C{s\\u0065t m(v){}}",
    "class C{a\\u0073ync m(){}}",
    "class C{st\\u0061tic m(){}}",
    "class C{m(){super.#x}}",
    "class C{#x;m(){super.#x}}",
    "({m(){super.#x}});",
    "class C{m(){super.'x'}}",
    "for(;){}",
    "for(){}",
    "for(a;b){}",
    "for(a b c){}",
    "for(a;b;c;d){}",
    "for(;;;){}",
    "for(a;b;;c){}",
    "for(var a=0;a<1;a++;a--){}",
    "for(let a=0;a<1;a++;a--){}",
    "for(const a=0;a<1;a;a){}",
    "for(x in a;1;){}",
    "for(var x in a;1;){}",
    "for(x of [],[]){}",
    "for(let x of [],[]){}",
    "for(var x of [],[]){}",
    "async function f(){for await(x of [],[]) {}}",
    "for(a;b)",
    "for(;;)",
    "if(0)else;",
    "if(0)",
    "if(0);else",
    "function f(){while(0)}",
    "with({})",
    "if true;",
    "if false;",
    "if();",
    "if{};else{}",
    "if{};else if{};else{}",
    "if(false){};else{}",
    "while 0 break;",
    "while 'x' break;",
    "while(){}",
    "do break;while false;",
    "do {}",
    "do {};while(false)",
    "do while(false)",
    "do{};while()",
    "switch(){}",
    "switch{case 0:break;default:break;}",
    "switch(value);",
    "switch(value){case:break;}",
    "switch(value){value=2;case 0:break;}",
    "switch(value){case 0 value=1;}",
    "switch(value){case 0:break;",
    "with{}",
    "try",
    "try{}",
    "try;catch{}",
    "try{}catch(){}",
    "try{}catch('x'){}",
    "try{}catch(22){}",
    "try{}catch(e=1){}",
    "try{}catch([e]=[]){}",
    "try{}catch({e}={}){}",
    "try{}catch e {}",
    "try{}catch;",
    "try{};catch(){}",
    "try{};catch{};finally{}",
    "try{}catch{}catch{}",
    "catch",
    "finally",
    "try{catch(){}",
    "try{}catch(){finally{}",
    "try(e){}catch(e){}",
    "try{}finally(e){}",
    "{let x=1",
    "function f(){var x=1",
    "var x=;",
    "let x=;",
    "const x=;",
    "x=;",
    "x+;",
    "f(,)",
    "f(a,,b)",
    "({a:})",
    "[...]",
    "obj[]",
    "new C(,)",
    "var x=*1;",
    "x\n++;",
    "++;",
    "({a:const});",
    "function f(){return const;}",
    "typeof ;",
    "void ;",
    "delete ;",
    "true ? : false",
    "true ? 1 :",
    "function* g(){yield ? yield : yield;}",
    "({};)*1;",
    "(a;b);",
    "async(a;b);",
    "(a;b)=>a;",
    "???(invalid)",
    "function(){}();",
    "if(true)const x;",
    "label:const x;",
    "for(1 in [];1;){}",
    "for(true?0:0 in {};false;);",
    "function* g(){for(yield '' in {};;);}",
    "function* g(){for(yield* '' in {};;);}",
    "async function f(){for(await x in {};;);}",
    "function* g(){yield 3+yield 4;}",
    "function f(){new.t\\u0061rget;}",
    "function f(){new.other;}",
    'x."";',
    'new x."";',
    "class C{#x;m(){const {#x:y}=this;}}",
    "a??b||c;var x=;",
    "function*g(){yield\n*[];}",
]) {
    negative(text, false);
    negative(text, true);
}
// A missing first operand has no preceding token. Exercise the raw source as
// well as the effect-checking prefix used by negative() above.
for (const text of ["*", "=", ".", "??", ">", "...", "???(invalid)"]) {
    const prepared = prepareBoundedScript(
        { id: "first-token-operand", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error",
        "raw missing operand: " + text,
    );
}
for (const text of [")", "]", ":", ".}", "x.}", "(.})", "({x:.}})", "function f(){new..};}"]) {
    const prepared = prepareBoundedScript(
        { id: "unconsumed-delimiter", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "unsupported-syntax",
        "unconsumed delimiter stays blocked: " + text,
    );
}
for (const keyword of [
    "break",
    "case",
    "catch",
    "continue",
    "debugger",
    "default",
    "delete",
    "do",
    "else",
    "finally",
    "for",
    "function",
    "if",
    "in",
    "instanceof",
    "new",
    "return",
    "super",
    "switch",
    "throw",
    "try",
    "typeof",
    "var",
    "void",
    "while",
    "with",
    "const",
    "class",
    "extends",
]) {
    negative(keyword + "=1;", false);
    negative(keyword + "=1;", true);
}
for (const text of [
    "var 1=1;",
    "var #x=1;",
    "function f(1,1){}",
    "var --x;",
    "var ++x;",
    "(async function*(x=await 1){});",
    "(async function*(x=await /x/){});",
    "async function f(){let\nawait 0;}",
    "function* f(){let\nyield 0;}",
    "class {}=1;",
    "class extends Object{}",
]) {
    negative(text, false, "restricted-identifier");
    negative(text, true, "restricted-identifier");
}
for (const text of ["function*g(){(x=yield)=>{}}", "async()=>{(x=await/r/g)=>{}}"]) {
    negative(text, false, "formal-parameters");
    negative(text, true, "formal-parameters");
}
negative("(yield*x)=1;", true);
for (const text of [
    "#!/*\nconsole.log('must not run');\nthese characters are not comments\n*/",
    "#!/*\nthrow 1;\nthese characters are not comments\n*/\n// tail comment",
]) {
    let effects = 0;
    const prepared = prepareBoundedScript(
        { id: "hashbang-comment", text },
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error",
        "hashbang ends at newline",
    );
    check(effects === 0, "hashbang error is inert");
}
negative("function f(){let\nyield 0;}", false);
negative("function f(){let\nyield 0;}", true);
for (const invalid of [
    "x y;",
    "({a b});",
    "class C{x y}",
    "async function f(){let\nawait 0;}",
    "function* f(){let\nyield 0;}",
    "for(a;b;c;d){}",
    "for(x of [],[]){}",
    "if(0)else;",
    "if true;",
    "while(){}",
    "switch(value){value=2;case 0:break;}",
    "try{}catch(e=1){}",
    "try{}catch(){}",
    "var x=;",
    "x+;",
    "for=1;",
    "(a;b);",
    'x."";',
    "for(1 in [];1;){}",
    "function* g(){yield 3+yield 4;}",
]) {
    for (const other of [
        "import.source(class { accessor x = 'resource' });",
        "async function f(){await import.source(class { accessor x = 'resource' });}",
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "({a:1 [key]:2});",
        "let q;let q;import.source(class { accessor x = 'combined-scope-veto' });",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + other, other + invalid]) {
            const prepared = prepareBoundedScript(
                { id: "grammar-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "whole-source veto: " + text,
            );
        }
    }
}
// Extra header operands must remain visible to the rejection audit.
for (const text of [
    "function*g(){(x=yield import.source(class { accessor x = 'veto' }))=>{}}",
    "async()=>{(x=await import.source(class { accessor x = 'veto' }))=>{}}",
    "(async function*(x=await import.source(class { accessor x = 'veto' })){});",
    "(async function*(x=await /x/v+import.source(class { accessor x = 'veto' })){});",
    "var --x=import.source(class { accessor x = 'veto' });",
    "(yield import.source(class { accessor x = 'veto' }))=1;",
    "/* var /* x */ =1; */\nimport.source(class { accessor x = 'veto' });",
    "class C{accessor x;}",
    "class C{accessor #x;}",
    "class C{static accessor x;}",
    "class C{accessor [key];}",
    "class C{accessor x;}var q=;",
    "var q=;class C{accessor x;}",
    "[1 import.source(class { accessor x = 'array-tail-veto' })];",
    "function f(x;y=import.source(class { accessor x = 'parameter-tail-veto' })){}",
    "var 1=import.source(class { accessor x = 'binding-tail-veto' });",
    "class C extends(x)=>[x.#foo]{#foo;}import.source(class { accessor x = 'private-veto' });",
    "x y;/(/;import.source(class { accessor x = 'pattern-veto' });",
    "({async function foo(x=import.source(class { accessor x = 'parameter-veto' })){}});",
    "class C{async function foo(){import.source(class { accessor x = 'body-veto' });}}",
    "({get a import(x){import.source(class { accessor x = 'nested-method-veto' });}});",
    "({x++;y=import.source(class { accessor x = 'veto' });});",
    "({var x=import.source(class { accessor x = 'veto' });x++;});",
    "({x++;y=function(){let q;let q;};});import.source(class { accessor x = 'combined-scope-veto' });",
    "class C{x=42\n*gen(){import.source(class { accessor x = 'veto' });}}",
    "class C{x=42\n*gen(){let q;let q;}}import.source(class { accessor x = 'combined-scope-veto' });",
    "class C{{import.source(class { accessor x = 'veto' });}}",
    "class C extends ()=>import.source(class { accessor x = 'veto' }){}",
    "async\n(x)=>import.source(class { accessor x = 'veto' });",
    "var f=()=>{}==import.source(class { accessor x = 'veto' });",
    "class C{x=()=>{}==import.source(class { accessor x = 'veto' });}",
    "class C extends (x)=>{let q;let q;}{}import.source(class { accessor x = 'combined-scope-veto' });",
    "function f,g(a=import.source(class { accessor x = 'veto' })){}",
    "function obj.f(){import.source(class { accessor x = 'veto' });}",
    "function f,g(){let q;let q;}import.source(class { accessor x = 'combined-scope-veto' });",
    "class extends import.source(class { accessor x = 'veto' }){}",
    "class {m(){import.source(class { accessor x = 'veto' });}}",
    "async function f(){class C{static{await import.source(class { accessor x = 'veto' });}}}",
    "function* g(){for(yield (class { accessor x }) in {};;);}",
    "function* g(){for(yield* '' in {};;);for(obj[yield 1] of []){}}",
    "async function f(){for(await x in {};;);for(obj[await 1] of []){}}",
    "for(;;a;import.source(class { accessor x = 'veto' })){}",
    "for(x of [],import.source(class { accessor x = 'veto' })){}",
    "for(;;a;function(){let q;let q;}){}import.source(class { accessor x = 'combined-scope-veto' });",
    "for(x of [],function(){let q;let q;}){}import.source(class { accessor x = 'combined-scope-veto' });",
    "if(import.source(class { accessor x = 'veto' });",
    "switch(import.source(class { accessor x = 'veto' });",
    "switch(value){import.source(class { accessor x = 'veto' });case 0:break;}",
    "switch(value){let q;case 0:let q;}import.source(class { accessor x = 'switch-scope-veto' });",
    "switch(){case 0:let q;case 1:let q;}import.source(class { accessor x = 'switch-scope-veto' });",
    "if(false){};else import.source(class { accessor x = 'veto' });",
    "try{}catch(x=import.source(class { accessor x = 'veto' })){}",
    "try{}catch([x]=import.source(class { accessor x = 'veto' })){}",
    "try{}catch(x=function(){let q;let q;}){}import.source(class { accessor x = 'combined-scope-veto' });",
    "try{}catch([x]=function(){let q;let q;}){}import.source(class { accessor x = 'combined-scope-veto' });",
    "catch({x=import.source(class { accessor x = 'veto' })}){}",
    "try import.source(class { accessor x = 'veto' });catch{}",
    "try{}catch import.source(class { accessor x = 'veto' });",
    "try{}finally import.source(class { accessor x = 'veto' });",
    "try{}catch(){let q;let q;}import.source(class { accessor x = 'combined-scope-veto' });",
    "{let q;let q;import.source(class { accessor x = 'combined-scope-veto' });",
    "function f(){import.source(class { accessor x = 'veto' });",
    "for=import.source(class { accessor x = 'veto' });",
    "class=function(){let q;let q;};import.source(class { accessor x = 'combined-scope-veto' });",
    "x=*import.source(class { accessor x = 'veto' });",
    "f(,import.source(class { accessor x = 'veto' }));",
    "({a:const,b:import.source(class { accessor x = 'veto' })});",
    "var x=;var q=import.source(class { accessor x = 'veto' });",
    "(a;import.source(class { accessor x = 'veto' }));",
    "(a;function(){let q;let q;});import.source(class { accessor x = 'combined-scope-veto' });",
    "x.\"\";import.source(class { accessor x = 'veto' });",
    "class C{#x;m(){const {#x:y}=import.source(class { accessor x = 'veto' });}}",
]) {
    const prepared = prepareBoundedScript(
        { id: "loop-header-veto", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
        "retained header: " + text,
    );
}
for (const text of [
    "using r=null;",
    "{using r=null;}",
    "async function f(){await using r=null;}",
    "function f(){using r=null;}",
    "using /* comment */ r=null;",
    "async function f(){await /* comment */ using r=null;}",
]) {
    const prepared = prepareBoundedScript(
        { id: "resource-boundary", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        text.startsWith("using")
            ? prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error"
            : prepared.kind === "ready",
        "resource declaration context: " + text,
    );
}
for (const text of [
    "function*g(){var f=(x=function*(){yield 2})=>x;yield f()().next().value}g().next().value===2",
    "function*g(){yield 1;var f=(x=2)=>x;yield f()}var it=g();it.next().value===1&&it.next().value===2",
    "async function g(){await 1;var f=(x=async()=>await 2)=>x;return f()}g() instanceof Promise",
    "function*g(){var f=(x=()=>class{m(){return 2}})=>x;yield new (f()())().m()}g().next().value===2",
    "var x=1;--x;++x;x===1",
    "var yield=2,x=3;(yield*x)===6",
    "var out='';async function f(){out='await';return 'async'(1)}f().catch(()=>{});out==='await'",
    "function*g(){yield 'yield';yield 'await';yield '...';}var it=g();it.next().value==='yield'&&it.next().value==='await'&&it.next().value==='...'",
    "var ok=false;try{'...'(1)}catch(e){ok=e instanceof TypeError}ok",
    "var ok=false;try{'async'(1)}catch(e){ok=e instanceof TypeError}ok",
    "function* g(){for(yield ('x' in {x:1});false;);}var it=g();it.next().value===true&&it.next().done",
    "function*g(){yield 1,yield 2;}var it=g();it.next().value===1&&it.next().value===2&&it.next().done",
    "function*g(){yield,yield;}var it=g();!it.next().done&&!it.next().done&&it.next().done",
    "function*g(){(yield)?yield:yield;}var it=g();!it.next().done&&!it.next(false).done&&it.next().done",
    "function*g(){return `1${yield}3${yield}5`}var it=g();!it.next().done&&!it.next(2).done&&it.next(4).value==='12345'",
    "function*g(){return `1${yield}`}var it=g();!it.next().done&&it.next(2).value==='12'",
    "var trace='';function F(){trace+='a';return function(){trace+='b';this.x=2}}var x=new new F;trace==='ab'&&x.x===2",
    "var trace='';function F(a){trace+=a;return function(b){trace+=b;this.x=2}}var x=new new F(1)(2);trace==='12'&&x.x===2",
    "var ok=false;try{new new Boolean(true)}catch(e){ok=e instanceof TypeError}ok",
    "var n=0;debugger;while(n++<2)debugger;debugger\nn===3",
    "eval('1;debugger;')===1",
    "class C{accessor\nx=2}var c=new C();c.accessor===undefined&&c.x===2",
    "class C{accessor=2;x=3}new C().accessor===2",
    "class C{accessor(){return 2}}new C().accessor()===2",
    "var x=1\nvar y=2\nx+y===3",
    "var x=1;var y=2;x+y===3",
    "var using=1;using\nusing=2;using===2",
    "let\nawait=2;await===2",
    "function f(){let\nyield=3;return yield}f()===3",
    "function* f(){var let=1;if(true)let\nyield 3;}f().next().value===3",
    "async function f(){var let=1;if(true)let\nawait 0;}typeof f==='function'",
    "class C{x=1\ny=2}new C().x+new C().y===3",
    "class C{g\\u0065t\nm(){return 2}}new C().get===undefined&&new C().m()===2",
    "class C{a\\u0073ync\nm(){return 2}}new C().async===undefined&&new C().m()===2",
    "class C{st\\u0061tic\nm(){return 2}}new C().static===undefined&&new C().m()===2",
    "({a:1,b:2}).a===1",
    "var get=1;({g\\u0065t,m(){return 2}}).get===1",
    "({get m(){return 2}}).m===2",
    "({async m(){return 2}}).m instanceof Function",
    "class B{get x(){return 3}}class C extends B{m(){return super.x}}new C().m()===3",
    "var o={x:1};o['x']===1",
    "/x/.test('x')",
    "async function f(){return await /x/}f() instanceof Promise",
    "var n=0;for(;;){n++;break}n===1",
    "var n=0;for(n=0;n<3;n++,n++){}n===4",
    "var n=0;for(var x in ({a:1},{b:2})){n++}n===1&&x==='b'",
    "var n=0;for(var x of ([1],[2])){n+=x}n===2",
    "var n=0;if(false);else n=1;n===1",
    "var n=0;do n++;while(false);n===1",
    "var n=0;if({})n=1;n===1",
    "var n=0;while({}){n=1;break}n===1",
    "var n=0;do while(false)n++;while(false);n===0",
    "var n=0;switch(({},1)){case 1:n=1;break;default:n=2}n===1",
    "var n=0;if(false)if(true)n=1;else n=2;else n=3;n===3",
    "var n=0;with({n:1}){}n===0",
    "var n=0;try{throw 1}catch{n++}finally{n++}n===2",
    "var n=0;try{throw [2]}catch([x]){n=x}n===2",
    "var n=0;try{throw {}}catch({x=2}){n=x}n===2",
    "var n=0;try{throw 2}catch(x){var x;n=x}n===2",
    "/=/.test('=') && /=a/.source==='=a'",
    "var x=6;x/=2;x===3",
    "var x=1;x++;++x;x===3",
    "var x=2,y=3;x*y===6&&x**y===8",
    "var x={null:2};x[null]===2",
    "var x=[,];x.length===1&&!(0 in x)",
    "var x={};x.a=1;delete x.a&&x.a===undefined",
    "({for:1,class:2}).for===1",
    "var async=1;async=2;async===2",
    "var let=1;let=2;let===2",
    "var yield=1;yield=2;yield===2",
    "var await=1;await=2;await===2",
    "var x=(1,2);x===2",
    "var x=((a,b)=>a+b)(1,2);x===3",
    "function F(){this.ok=new.target===F}new F().ok",
    "class C{#x=2;m(){const {x}= {x:this.#x};return x}}new C().m()===2",
    "var x={'}':1};x['}']===1",
    "({async function(){return 1}}).function instanceof Function",
    "class C{async function(){return 1}}new C().function instanceof Function",
    "({get function(){return 2}}).function===2",
    "class C{x=()=>{}\n*g(){yield 2}}new C().g().next().value===2",
    "class C{x=()=>{}\n*g(){return 2}}new C().g().next().value===2",
    "var f=()=>{}\n+1;typeof f==='function'",
    "var x=1;({x,y:x+1}).y===2",
    "var x=1;({x,*g(){yield 2}}).g().next().value===2",
    "var x=1;({x,async *g(){yield 2}}).x===1",
    'class C{x="string";[0](){return 2}}new C()[0]()===2',
    "class C{x=42;*gen(){yield 2}}new C().gen().next().value===2",
    "class C{static\n{this.x=1}}C.x===1",
    "function async(){this.x=2}new async().x===2",
    "var async=x=>x+1;async\n(1)===2",
    "var async=x=>x+1;\\u0061sync(1)===2",
    "function async(){return Object}class C extends async(){}new C() instanceof Object",
    "var name;for(var f=()=>0 in(name=f.name,{})){}name==='f'",
    "var f=()=>{};typeof f==='function'",
    "var x=0;if(')')x++;while('}') {x++;break;}do{x++;}while(false);x===3",
    "var x=0;switch(':'){case ')':case ';':case '}':x=1;break;case ':':x=2;}x===2",
    "var x;for(x in ';'){}x==='0'",
    "var x;for(x of '}'){}x==='}'",
    "var f=()=>{},g=()=>1;g()===1",
    "var async=0;async\nx=>x;async===0",
    "function f(a,b){return a+b}f(1,2)===3",
    "var f=function named(a){return a};f(2)===2",
    "var C=class extends Object{};new C() instanceof Object",
    "var C=class {};typeof C==='function'",
    "class C{static{async function f(){await 0;}}}typeof C==='function'",
]) {
    const prepared = prepareBoundedScript(
        { id: "grammar-valid", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(prepared.kind === "ready", "valid: " + text);
    if (prepared.kind !== "ready") {
        continue;
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "value: " + text,
    );
}

// Missing delimiters retain every following expression and scope in the audit.
for (const text of [
    "async function f(){for await await(let x of []){}}",
    "function f() 0",
    "async function f() 0",
    "function fa,b){return a+b;}",
    "const f=(a,b=>a+b;",
    "class C extends Object{constructor(){super(;}m(){return super.x;}}",
    "const o={m(a){return a;},[f(]:2};",
    "for(var i=0;i<2;i++{f(i);}",
    "for(let x of [1,2){f(x);}",
    "for(const x in {}f(x);",
    "if(x){f(;}else{g();}",
    "try{f();}catch({x){g(x);}finally{h();}",
    "const x=f(a,[b,{c:1});",
    "const x=(a+b*c;",
]) {
    negative(text, false);
    negative(text, true);
    for (const source of [
        "import.source(class { accessor x = 'delimiter-veto' });" + text,
        text + ";import.source(class { accessor x = 'delimiter-veto' });",
    ]) {
        const prepared = prepareBoundedScript(
            { id: "delimiter-veto", text: source },
            new Realm((_line: string) => {}, "script"),
        );
        check(
            prepared.kind === "blocked" && prepared.rejection.kind === "unsupported-syntax",
            "retained unsupported syntax: " + source,
        );
    }
}
for (const text of [
    "function f(a,b}{return a+b;}",
    "function f(a,b)return a+b;}",
    "class C;m(){}}",
    "async function f(a)await a;}",
]) {
    const prepared = prepareBoundedScript(
        { id: "unmatched-audit-brace", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "unsupported-syntax",
        "unmatched brace cannot supply scope proof: " + text,
    );
}

negative("(async function*(x=await /x/v){});", false, "restricted-identifier");
negative("(async function*(x=await /x/v){});", true, "restricted-identifier");
console.log("Grammar boundary certification passed");
