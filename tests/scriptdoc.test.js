import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScriptDoc, serializeScriptDoc, cleanScript } from '../js/core/scriptdoc.js';

const SAMPLE = `**KADR 1**
*Ko'rinish:* Tungi shahar. Bino tomining chetida, to'lin oy fonida qora mushuk o'tiribdi.
*Mushuk (hayolida):* "Yana o'sha zerikarli tun..."

**KADR 2**
*Ko mezon:* Mushuk baland tomdan pastdagi qorong'u tor ko'chaga sakraydi.
*SFX (Ovoz effekti):* SHVV-V-V!`;

test('parseScriptDoc: the user sample', () => {
  const doc = parseScriptDoc(SAMPLE);
  assert.equal(doc.title, undefined);
  assert.equal(doc.panels.length, 2);
  assert.deepEqual(doc.panels[0], { n: 1, lines: [
    { kind: 'scene', text: "Tungi shahar. Bino tomining chetida, to'lin oy fonida qora mushuk o'tiribdi." },
    { kind: 'thought', speaker: 'Mushuk', text: "Yana o'sha zerikarli tun..." },
  ] });
  assert.deepEqual(doc.panels[1], { n: 2, lines: [
    { kind: 'scene', text: "Mushuk baland tomdan pastdagi qorong'u tor ko'chaga sakraydi." },
    { kind: 'sfx', text: 'SHVV-V-V!' },
  ] });
});

test('serializeScriptDoc: clean canonical text, no asterisks or wrapping quotes', () => {
  const out = serializeScriptDoc(parseScriptDoc(SAMPLE));
  assert.equal(out, `KADR 1
Ko'rinish: Tungi shahar. Bino tomining chetida, to'lin oy fonida qora mushuk o'tiribdi.
Mushuk (xayolida): Yana o'sha zerikarli tun...

KADR 2
Ko'rinish: Mushuk baland tomdan pastdagi qorong'u tor ko'chaga sakraydi.
SFX: SHVV-V-V!`);
  assert.doesNotMatch(out, /\*/);
});

test('round trip parse -> serialize -> parse is stable', () => {
  const variants = [SAMPLE, `**SARLAVHA: Mushuk va bo'ri**

**1-PANEL**
*Tasvir:* O'rmon.
**Bo'ri:** "Kim bor?"
*Izoh:* Bir kuni...
Kadr 2: Oy chiqadi.
- Ovoz effekti: VUSH!
Hikoya: Tun tugadi.
Ali (xayolida): Qo'rqmayman.
Oddiy matn qatori, ikki nuqtasiz.`];
  for (const text of variants) {
    const once = serializeScriptDoc(parseScriptDoc(text));
    const doc2 = parseScriptDoc(once);
    assert.equal(serializeScriptDoc(doc2), once);
    assert.deepEqual(doc2, parseScriptDoc(once));
  }
});

test('parseScriptDoc: header, title and label variants', () => {
  const doc = parseScriptDoc(`**SARLAVHA: Tungi sarguzasht**
Kirish matni.
Kadr 1:
*Tasvir:* O'rmon.
**Bo'ri:** «Kim bor?»
Izoh: Bir kuni...
Hikoya: Tun.
Ovoz effekti: BAM!
**2-PANEL**
Kadr 3: Oy chiqadi.
Ali (xayolida): Qo'rqmayman.
Matn qatori.`);
  assert.equal(doc.title, 'Tungi sarguzasht');
  assert.deepEqual(doc.intro, [{ kind: 'text', text: 'Kirish matni.' }]);
  assert.deepEqual(doc.panels.map((p) => p.n), [1, 2, 3]);
  assert.deepEqual(doc.panels[0].lines.map((l) => l.kind), ['scene', 'dialogue', 'caption', 'caption', 'sfx']);
  assert.equal(doc.panels[0].lines[1].speaker, "Bo'ri");
  assert.equal(doc.panels[0].lines[1].text, 'Kim bor?');
  assert.deepEqual(doc.panels[2].lines, [
    { kind: 'scene', text: 'Oy chiqadi.' },
    { kind: 'thought', speaker: 'Ali', text: "Qo'rqmayman." },
    { kind: 'text', text: 'Matn qatori.' },
  ]);
});

test('serializeScriptDoc renumbers panels; empty text survives as an empty labelled line', () => {
  const out = serializeScriptDoc({ title: 'T', panels: [
    { n: 5, lines: [{ kind: 'dialogue', speaker: '', text: 'Salom' }, { kind: 'caption', text: '' }] },
    { n: 9, lines: [{ kind: 'thought', speaker: 'Ali', text: 'Hm' }] },
  ] });
  assert.equal(out, 'SARLAVHA: T\n\nKADR 1\nPersonaj: Salom\nIzoh: \n\nKADR 2\nAli (xayolida): Hm');
  assert.deepEqual(parseScriptDoc(out).panels[0].lines[1], { kind: 'caption', text: '' });
});

test('cleanScript: AI markdown becomes the clean format; free text is left alone', () => {
  assert.match(cleanScript(SAMPLE), /^KADR 1\nKo'rinish: /);
  assert.equal(cleanScript('  Bir kuni mushuk tomga chiqdi.  '), 'Bir kuni mushuk tomga chiqdi.');
});
