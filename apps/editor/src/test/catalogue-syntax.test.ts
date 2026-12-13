import { describe, expect, it } from "vitest"

import { parityMismatches, parseMessage } from "./catalogue-syntax"

describe("catalogue syntax checks", () => {
  const known = new Set(["count", "label"])

  it.each([
    ["Remove {{name}} from <organisation />?", []],
    ["<strong>{{members}}</strong> · {{roles}}", []],
    ['$t(label), $t(count, {"count": {{total}} })', []],
    ["<strong>Unclosed", ["unclosed tag <strong>"]],
    [
      "Mismatched <strong>text</em>",
      ["unexpected closing tag </em>", "unclosed tag <strong>"],
    ],
    [
      "Bad </organisation />",
      ["malformed tag </organisation />", "stray angle bracket"],
    ],
    ["Stray < bracket", ["stray angle bracket"]],
    ["Broken {{name} brace", ["stray or unsupported brace"]],
    ["Single {name} brace", ["stray or unsupported brace"]],
    ["$t(missing.key)", ['unknown nested key "missing.key"']],
    ["$t(count", ["malformed $t() nesting"]],
    [
      '$t(count, {"count": {{total}})',
      ['invalid JSON options in $t(count, {"count": {{total}})'],
    ],
    ["$t(count, {bad})", ["invalid JSON options in $t(count, {bad})"]],
    [
      '$t(count, {"a": "{{"})',
      ['malformed placeholder in $t(count, {"a": "{{"})'],
    ],
    ["$t(count, [1])", ["non-object options in $t(count, [1])"]],
    [
      '$t(count, {"count": {{total, number}} })',
      ['formatted placeholder in $t(count, {"count": {{total, number}} })'],
    ],
  ])("reports the syntax errors in %j", (message, expectedErrors) => {
    expect(parseMessage(message, known).errors).toEqual(expectedErrors)
  })

  it("reports tag, placeholder, format and nesting option-binding mismatches against English", () => {
    const source = {
      leave: "Leave <organisation />?",
      role: "{{name}} is now {{role}}.",
      items_one: "{{count, number}} item",
      items_other: "{{count, number}} items",
      worded_one: "One thing",
      worded_other: "{{count, number}} things",
      minutes_one: "{{count, number}} minute",
      minutes_other: "{{count, number}} minutes",
      seconds_one: "{{count, number}} second",
      seconds_other: "{{count, number}} seconds",
      duration:
        '$t(minutes, {"count": {{minutes}} }) and $t(seconds, {"count": {{seconds}} })',
      reordered:
        '$t(minutes, {"count": {{minutes}} }) and $t(seconds, {"count": {{seconds}} })',
      quotedCount: '$t(minutes, {"count": {{minutes}} })',
      combined: '$t(items, {"count": {{total}} })',
    }
    const translated = {
      leave: "Gadael <org />?",
      role: "{{naem}} yw {{role}}.",
      items_zero: "Dim eitemau",
      items_one: "Un eitem",
      items_two: "Dwy eitem",
      items_few: "{{count}} eitem",
      items_many: "Eitemau",
      items_other: "{{count, number}} o eitemau",
      // Welsh `_one` keeping `{{count, number}}` when English `_one` words it out is valid.
      worded_zero: "Dim pethau",
      worded_one: "{{count, number}} peth",
      worded_two: "Dau beth",
      worded_few: "{{count, number}} peth",
      worded_many: "{{count, number}} peth",
      worded_other: "{{count, number}} o bethau",
      minutes_zero: "{{count, number}} munud",
      minutes_one: "{{count, number}} munud",
      minutes_two: "{{count, number}} funud",
      minutes_few: "{{count, number}} munud",
      minutes_many: "{{count, number}} munud",
      minutes_other: "{{count, number}} munud",
      seconds_zero: "{{count, number}} eiliad",
      seconds_one: "{{count, number}} eiliad",
      seconds_two: "{{count, number}} eiliad",
      seconds_few: "{{count, number}} eiliad",
      seconds_many: "{{count, number}} eiliad",
      seconds_other: "{{count, number}} eiliad",
      // Swapped bindings: same targets and placeholder set, wrong binding per target.
      duration:
        '$t(minutes, {"count": {{seconds}} }), $t(seconds, {"count": {{minutes}} })',
      // Reordering the two `$t()` calls with intact bindings stays valid.
      reordered:
        '$t(seconds, {"count": {{seconds}} }), $t(minutes, {"count": {{minutes}} })',
      // Quoting a bare numeric `count` turns it into a string and breaks pluralisation.
      quotedCount: '$t(minutes, {"count": "{{minutes}}"})',
      combined: '$t(leave, {"count": {{total}} })',
    }
    expect(parityMismatches(translated, source)).toEqual([
      "leave: tags [<org />] !== en [<organisation />]",
      "role: placeholders [naem, role] !== en [name, role]",
      "items_few: count placeholder [count] !== en [count, number]",
      "items_many: missing count placeholder [count, number]",
      'duration: nested calls [minutes:{"count":{{seconds}}}, seconds:{"count":{{minutes}}}] !== en [minutes:{"count":{{minutes}}}, seconds:{"count":{{seconds}}}]',
      'quotedCount: nested calls [minutes:{"count":"{{minutes}}"}] !== en [minutes:{"count":{{minutes}}}]',
      'combined: nested calls [leave:{"count":{{total}}}] !== en [items:{"count":{{total}}}]',
    ])
  })
})
