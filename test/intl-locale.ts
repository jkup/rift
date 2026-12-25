import { Realm } from "../src/realm.js";
import { registerIntl } from "../src/builtins/intl/intl.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import type { ValueCompletion } from "../src/runtime.js";

function makeRealm(): Realm {
    const realm = new Realm((_line: string): void => {}, "script");
    registerIntl(realm);
    return realm;
}
function run(text: string, realm: Realm = makeRealm()): ValueCompletion {
    const prepared = prepareBoundedScript({ id: "intl-locale", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare: " + text);
    }
    return evaluateScript(createScriptSession(), prepared.record).completion;
}
function check(text: string, realm: Realm = makeRealm()): void {
    const result = run(text, realm);
    if (result.type !== "normal" || result.value.kind !== "boolean" || !result.value.value) {
        throw new Error("Intl check failed: " + text);
    }
}
for (const text of [
    'new Intl.Locale("und").maximize().toString()==="en-Latn-US"&&new Intl.Locale("und").minimize().toString()==="en"',
    'var l=new Intl.Locale("abcde-u-ca-true-foo");l.toString()==="abcde-u-ca-true-foo"&&l.calendar==="true-foo"&&l.maximize().toString()===l.toString()',
    'Intl.getCanonicalLocales(["iw-IL", "he-IL", "EN-us"]).join() === "he-IL,en-US"',
    "Intl.getCanonicalLocales(undefined).length===0&&Intl.getCanonicalLocales(7).length===0",
    'var x=Intl.getCanonicalLocales("en"); x.push("fr"); x.join()==="en,fr"',
    'var seen=[];var list=new Proxy({0:"en",2:"fr",length:3},{get(t,k){seen.push("get:"+k);return t[k]},has(t,k){seen.push("has:"+k);return k in t}});Intl.getCanonicalLocales(list).join()==="en,fr"&&seen.join()==="get:length,has:0,get:0,has:1,has:2,get:2"',
    'var list=Object.create({1:"FR"});list.length=2;Intl.getCanonicalLocales(list).join()==="fr"',
    'var seen=[];var tag={get [Symbol.toPrimitive](){seen.push("primitive");return function(hint){seen.push(hint);return "iw"}}};Intl.getCanonicalLocales([tag]).join()==="he"&&seen.join()==="primitive,string"',
    'var count=0;try{Intl.getCanonicalLocales([1,{toString(){count++;return "en"}}])}catch(e){count+=e instanceof TypeError?10:100}count===10',
    "var marker={};var seen=0;try{Intl.getCanonicalLocales(new Proxy({length:1},{has(){throw marker},get(t,k){seen++;return t[k]}}))}catch(e){seen+=e===marker?10:100}seen===11",
    'var list={length:2,get 0(){this.length=0;return "en"},1:"fr"};Intl.getCanonicalLocales(list).join()==="en,fr"',
    'var l=new Intl.Locale("iw-u-ca-islamicc");l.toString()==="he-u-ca-islamic-civil"&&l.calendar==="islamic-civil"',
    'var l=new Intl.Locale("zh-TW");l.maximize().toString()==="zh-Hant-TW"&&l.maximize().minimize().toString()==="zh-TW"',
    'var l=new Intl.Locale("en-u-kn-kf-upper-nu-latn-ca-gregory");l.numeric&&l.caseFirst==="upper"&&l.numberingSystem==="latn"&&l.calendar==="gregory"',
    'var l=new Intl.Locale("en");l.language==="en"&&l.baseName==="en"&&l.script===undefined&&l.region===undefined&&l.variants===undefined&&l.calendar===undefined&&!l.numeric',
    'var l=new Intl.Locale("EN-Latn-US-fonipa-u-ca-gregory-x-foo",{language:"fr",region:"CA",variants:"1994-abcde",calendar:"ISLAMICC",firstDayOfWeek:1,numeric:true});l.toString()==="fr-Latn-CA-1994-abcde-u-ca-islamic-civil-fw-mon-kn-x-foo"&&l.firstDayOfWeek==="mon"',
    'var l=new Intl.Locale("en",{calendar:"true",collation:"true",hourCycle:undefined});l.calendar===""&&l.collation===""&&l.hourCycle===undefined&&l.toString()==="en-u-ca-co"',
    'var seen=[];var options=new Proxy({},{get(t,k){seen.push(k)}});new Intl.Locale("en",options);seen.join()==="language,script,region,variants,calendar,collation,firstDayOfWeek,hourCycle,caseFirst,numeric,numberingSystem"',
    'var seen=[];function F(){}var target=new Proxy(F,{get(t,k){seen.push(k);return t[k]}});Reflect.construct(Intl.Locale,[{toString(){seen.push("tag");return "en"}},new Proxy({},{get(t,k){seen.push(k)}})],target);seen.join()==="prototype,tag,language,script,region,variants,calendar,collation,firstDayOfWeek,hourCycle,caseFirst,numeric,numberingSystem"',
    'var seen=0;try{new Intl.Locale("bad_tag",{get language(){seen++}})}catch(e){seen+=e instanceof RangeError?10:100}seen===10',
    'var seen=0;try{new Intl.Locale("bad_tag",null)}catch(e){seen+=e instanceof TypeError?10:100}seen===10',
    'var seen=0;try{new Intl.Locale("en",{language:"abcd",get script(){seen++}})}catch(e){seen+=e instanceof RangeError?10:100}seen===10',
    'var seen=0;var l=new Intl.Locale("en",{numeric:{valueOf(){seen++}}});l.numeric&&seen===0',
    'var l=new Intl.Locale("en");l.toString=function(){throw 42};l[Symbol.toPrimitive]=function(){throw 43};Intl.getCanonicalLocales(l)[0]==="en"&&Intl.getCanonicalLocales([l])[0]==="en"&&new Intl.Locale(l).toString()==="en"',
    'var l=new Intl.Locale("en");var count=0;try{Intl.Locale.prototype.toString.call(new Proxy(l,{}))}catch(e){count+=e instanceof TypeError?1:100}try{Intl.Locale.prototype.maximize.call(Intl.Locale.prototype)}catch(e){count+=e instanceof TypeError?1:100}count===2',
    'class L extends Intl.Locale{}var l=new L("en");l instanceof L&&l.maximize() instanceof Intl.Locale&&!(l.maximize() instanceof L)',
    'var L=Intl.Locale,l=new L("en");Intl.Locale=function(){throw 42};l.constructor=function(){throw 43};Object.getPrototypeOf(l.maximize())===L.prototype',
    'var descriptor=Object.getOwnPropertyDescriptor(Intl.Locale,"prototype");!descriptor.writable&&!descriptor.enumerable&&!descriptor.configurable&&Intl.Locale.name==="Locale"&&Intl.Locale.length===1&&Intl.getCanonicalLocales.length===1',
    'Object.prototype.toString.call(Intl)==="[object Intl]"&&Object.prototype.toString.call(new Intl.Locale("en"))==="[object Intl.Locale]"',
    'var n=0;for(var value of [undefined,null,1,true,Symbol(),1n]){try{new Intl.Locale(value)}catch(e){if(e instanceof TypeError)n++}}try{Intl.Locale("en")}catch(e){if(e instanceof TypeError)n++}n===7',
]) {
    check(text);
}

for (const text of [
    'var l=new Intl.Locale("ar-Latn");l.getTextInfo().direction==="ltr"&&new Intl.Locale("en-Arab").getTextInfo().direction==="rtl"',
    '["ar-Zzzz","en-Brai","en-Qaaq","abcdefgh"].every(id=>new Intl.Locale(id).getTextInfo().direction===undefined)',
    'new Intl.Locale("abcdefgh-Arab").getTextInfo().direction==="rtl"&&new Intl.Locale("und").getTextInfo().direction==="ltr"',
    'new Intl.Locale("pa").getTextInfo().direction==="ltr"&&new Intl.Locale("pa-PK").getTextInfo().direction==="rtl"',
    'var w=new Intl.Locale("fa-JP-u-sd-inka-rg-afzzzz").getWeekInfo();w.firstDay===6&&w.weekend.join()==="4,5"',
    'var w=new Intl.Locale("fa-JP-u-sd-inka").getWeekInfo();w.firstDay===7&&w.weekend.join()==="6,7"',
    'var w=new Intl.Locale("fa-u-sd-inka").getWeekInfo();w.firstDay===7&&w.weekend.join()==="7"',
    'var w=new Intl.Locale("fa").getWeekInfo();w.firstDay===6&&w.weekend.join()==="5"',
    'new Intl.Locale("eo").getWeekInfo().firstDay===1&&new Intl.Locale("und").getWeekInfo().firstDay===7',
    'var w=new Intl.Locale("en-US-u-fw-wed",{firstDayOfWeek:1}).getWeekInfo();w.firstDay===1&&w.weekend.join()==="6,7"',
    'new Intl.Locale("en-GB-u-fw-sun").getWeekInfo().firstDay===7&&new Intl.Locale("en-US-u-fw-true-mon").getWeekInfo().firstDay===7',
    'var l=new Intl.Locale("en-US"),a=l.getWeekInfo(),b=l.getWeekInfo();a!==b&&a.weekend!==b.weekend&&l.getTextInfo()!==l.getTextInfo()',
    'var l=new Intl.Locale("en-US"),t=l.getTextInfo(),w=l.getWeekInfo();Reflect.ownKeys(t).join()==="direction"&&Reflect.ownKeys(w).join()==="firstDay,weekend"&&[t,w].every(o=>Reflect.ownKeys(o).every(k=>{var d=Object.getOwnPropertyDescriptor(o,k);return d.writable&&d.enumerable&&d.configurable}))',
    'class L extends Intl.Locale{get script(){throw 1}get region(){throw 2}get firstDayOfWeek(){throw 3}maximize(){throw 4}}var l=new L("ar-US");l.getTextInfo().direction==="rtl"&&l.getWeekInfo().firstDay===7',
    'for(var name of ["firstDay","weekend","direction"]){Object.defineProperty(Object.prototype,name,{set(){throw 1}})}var l=new Intl.Locale("en-US");l.getWeekInfo().firstDay===7&&l.getTextInfo().direction==="ltr"',
    '["getTextInfo","getWeekInfo"].every(k=>{var d=Object.getOwnPropertyDescriptor(Intl.Locale.prototype,k);return d.value.name===k&&d.value.length===0&&d.writable&&!d.enumerable&&d.configurable})',
    'var count=0;for(var f of [Intl.Locale.prototype.getTextInfo,Intl.Locale.prototype.getWeekInfo]){for(var value of [null,{},Intl.Locale.prototype,new Proxy(new Intl.Locale("en"),{})]){try{f.call(value)}catch(e){if(e instanceof TypeError)count++}}}count===8',
]) {
    check(text);
}

for (const text of [
    'new Intl.Locale("fa-JP-u-sd-inka-rg-thzzzz").getCalendars().join()==="buddhist,gregory"',
    'new Intl.Locale("fa-JP-u-sd-inka").getCalendars().join()==="gregory,japanese"&&new Intl.Locale("fa-u-sd-inka").getCalendars().join()==="gregory,indian"',
    'new Intl.Locale("fa").getCalendars().join()==="persian,gregory,islamic,islamic-civil,islamic-tbla"&&new Intl.Locale("abcdefgh").getCalendars().join()==="gregory"',
    'var l=new Intl.Locale("th-u-ca-islamicc");l.getCalendars().join()==="islamic-civil"&&new Intl.Locale(l,{calendar:"japanese"}).getCalendars().join()==="japanese"',
    'var a=new Intl.Locale("en-u-ca-true").getCalendars();a.length===1&&a[0]===""',
    'new Intl.Locale("fr-CA").getHourCycles().join()==="h23,h12"&&new Intl.Locale("en-CA").getHourCycles().join()==="h12,h23"',
    'new Intl.Locale("en-US-u-rg-gbzzzz").getHourCycles().join()==="h23,h12"&&new Intl.Locale("en-u-sd-gbeng").getHourCycles().join()==="h23,h12"',
    'new Intl.Locale("ja").getHourCycles().join()==="h23,h11,h12"&&new Intl.Locale("en-US-u-hc-h24",{hourCycle:"h11"}).getHourCycles().join()==="h11"',
    'new Intl.Locale("en-US-u-rg-ukzzzz").getWeekInfo().firstDay===1&&new Intl.Locale("en-US-u-rg-zzzzzz").getWeekInfo().firstDay===7',
    'new Intl.Locale("th-TH-u-rg-uszzzz").getCalendars().join()==="buddhist,gregory"&&new Intl.Locale("en-US-u-rg-zzzzzz").getHourCycles().join()==="h12,h23"',
    'new Intl.Locale("en-u-rg-uszzzz").getTimeZones()===undefined&&new Intl.Locale("en-001").getTimeZones().length===0',
    'new Intl.Locale("en-GB-u-rg-uszzzz").getTimeZones().join()==="Europe/London"&&new Intl.Locale("und-KI").getTimeZones().join()==="Pacific/Kanton,Pacific/Kiritimati,Pacific/Tarawa"',
    'var l=new Intl.Locale("ja-JP");[l.getCalendars,l.getHourCycles,l.getTimeZones].every(f=>{var a=f.call(l),b=f.call(l);a[0]="changed";return Array.isArray(a)&&a!==b&&b[0]!=="changed"&&f.call(l)[0]===b[0]})',
    '["getCalendars","getHourCycles","getTimeZones"].every(k=>{var d=Object.getOwnPropertyDescriptor(Intl.Locale.prototype,k);return d.value.name===k&&d.value.length===0&&d.writable&&!d.enumerable&&d.configurable})',
    'var l=new Intl.Locale("en"),count=0;for(var f of [l.getCalendars,l.getHourCycles,l.getTimeZones]){try{f.call(new Proxy(l,{}))}catch(e){if(e instanceof TypeError)count++}}count===3',
]) {
    check(text);
}

for (const text of [
    'new Intl.Locale("ar").getNumberingSystems().join()==="latn"&&new Intl.Locale("ar-EG-fonipa").getNumberingSystems().join()==="arab"',
    'new Intl.Locale("bn-BD").getNumberingSystems().join()==="beng"&&new Intl.Locale("bn-IN").getNumberingSystems().join()==="latn"',
    'new Intl.Locale("ks").getNumberingSystems().join()==="arabext"&&new Intl.Locale("ks-Deva-IN").getNumberingSystems().join()==="latn"',
    'new Intl.Locale("ff-Adlm-GN").getNumberingSystems().join()==="adlm"&&new Intl.Locale("und-BD").getNumberingSystems().join()==="latn"',
    'new Intl.Locale("de-AT").getCollations().join()==="emoji,eor,phonebk"&&new Intl.Locale("si-LK").getCollations().join()==="dict,emoji,eor"',
    'new Intl.Locale("yue-Hant-HK").getCollations().join()==="emoji,eor,pinyin,stroke,unihan,zhuyin"&&new Intl.Locale("es").getCollations().join()==="emoji,eor,trad"',
    'new Intl.Locale("ko").getCollations().join()==="emoji,eor,searchjl,unihan"&&new Intl.Locale("abcdefgh").getCollations().join()==="emoji,eor"',
    'var l=new Intl.Locale("de-u-co-stroke-nu-arab",{collation:"abcde",numberingSystem:"unknown"});l.getCollations().join()==="abcde"&&l.getNumberingSystems().join()==="unknown"',
    'var l=new Intl.Locale("de-u-co-true-nu-true");[l.getCollations(),l.getNumberingSystems()].every(a=>a.length===1&&a[0]==="")',
    'class L extends Intl.Locale{get baseName(){throw 1}get collation(){throw 2}get numberingSystem(){throw 3}}var l=new L("bn");l.getCollations().join()==="emoji,eor,trad"&&l.getNumberingSystems().join()==="beng"',
    'var l=new Intl.Locale("de");[l.getCollations,l.getNumberingSystems].every(f=>{var a=f.call(l),b=f.call(l);a[0]="changed";return Array.isArray(a)&&a!==b&&b[0]!=="changed"&&f.call(l)[0]===b[0]})',
    '["getCollations","getNumberingSystems"].every(k=>{var d=Object.getOwnPropertyDescriptor(Intl.Locale.prototype,k);return d.value.name===k&&d.value.length===0&&d.writable&&!d.enumerable&&d.configurable})',
    'var l=new Intl.Locale("en"),count=0;for(var f of [l.getCollations,l.getNumberingSystems]){try{f.call(new Proxy(l,{}))}catch(e){if(e instanceof TypeError)count++}}count===2',
]) {
    check(text);
}

const owner = makeRealm(),
    caller = makeRealm();
const constructor = run("Intl.Locale", owner);
const canon = run("Intl.getCanonicalLocales", owner);
const foreign = run("function Target(){};Target.prototype=0;Target", caller);
if (constructor.type !== "normal" || canon.type !== "normal" || foreign.type !== "normal") {
    throw new Error("missing cross-Realm values");
}
caller.defineScriptGlobal("ForeignLocale", { value: constructor.value });
caller.defineScriptGlobal("foreignCanonical", { value: canon.value });
check(
    'var l=Reflect.construct(ForeignLocale,["en"],Target);Object.getPrototypeOf(l)===Intl.Locale.prototype',
    caller,
);
caller.defineScriptGlobal("foreignObjectPrototype", {
    value: { kind: "object", object: owner.objectPrototype },
});
caller.defineScriptGlobal("foreignArrayPrototype", {
    value: { kind: "object", object: owner.arrayPrototype },
});
check(
    'var local=new Intl.Locale("en"),week=ForeignLocale.prototype.getWeekInfo.call(local),text=ForeignLocale.prototype.getTextInfo.call(local);Object.getPrototypeOf(text)===foreignObjectPrototype&&Object.getPrototypeOf(week)===foreignObjectPrototype&&Object.getPrototypeOf(week.weekend)===foreignArrayPrototype',
    caller,
);
check(
    'var us=new Intl.Locale("en-US");["getCalendars","getCollations","getHourCycles","getNumberingSystems","getTimeZones"].every(k=>Object.getPrototypeOf(ForeignLocale.prototype[k].call(us))===foreignArrayPrototype)',
    caller,
);
const failure = run("foreignCanonical([1])", caller);
if (
    failure.type !== "throw" ||
    failure.value.kind !== "object" ||
    failure.value.object.getPrototypeOf() !== owner.getErrorPrototype("TypeError")
) {
    throw new Error("Intl error used the calling Realm");
}
console.log("Intl locale semantics passed");
