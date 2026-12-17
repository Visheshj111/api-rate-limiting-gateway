import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "../../web/src/modules/activity/utils/csv.ts";

test("activity exports escape quotes and neutralize spreadsheet formulas", () => {
  const csv = toCsv([
    ["Endpoint", "Client", "Status"],
    ['/orders,"today"', "  =SUM(A1)", 429],
    ["/probe", "@worker", null],
  ]);
  assert.equal(csv, [
    '"Endpoint","Client","Status"',
    '"/orders,""today""","\'  =SUM(A1)","429"',
    '"/probe","\'@worker",""',
  ].join("\r\n"));
});
